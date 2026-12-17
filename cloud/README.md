# Aura live AWS backend

The `cloud/` folder contains the larger live backend for trips, alerts, route selection and device communication. It is separate from the smaller `infra/` data API, but it can read the zone and scenario tables created there.

## How a request moves through the backend

```text
Web app / iPhone / Apple Watch
    → API Gateway HTTP API
    → Cognito identity check
    → Lambda handler
    → domain logic + DynamoDB
    → response and domain event
```

The main application pieces are:

- `functions/app/` — HTTP routes and request handling
- `functions/domain/` — trip state, AQI evaluation, alerts and route scoring
- `functions/repo/` — DynamoDB and in-memory repositories
- `functions/services/` — EventBridge, push and realtime integrations
- `lib/data-stack.ts` — Cognito and persistent application tables
- `lib/app-stack.ts` — HTTP API, Lambda functions, events, routing and monitoring

## AWS services in this layer

### Identity and API access

Amazon Cognito provides separate clients for the web dashboard, iPhone companion and watch pairing flow. API Gateway exposes the HTTP API and uses the Cognito identity in the request.

### Application data

Lambda functions read and write DynamoDB tables for trips, alerts, users, idempotency and watch pairing. Tables use on-demand billing, encryption, point-in-time recovery where appropriate and retention policies designed to protect user data during redeployments.

### Route recommendations

The route service can call Amazon Location Service for route candidates. Aura then scores those candidates against zone AQI values, estimated exposure and the user's travel mode.

### Events, notifications and realtime updates

Trip and alert changes are published to an EventBridge bus. Rules send those events to:

- A realtime publisher for AppSync Events user channels
- A notifier that sends push notifications through SNS when configured: APNs for the watch and iPhone, Firebase Cloud Messaging for the Android app

Both event paths use retries and dead-letter queues so a temporary downstream failure does not silently lose an alert.

### Monitoring

CloudWatch receives Lambda logs, API metrics, custom application metrics and alarms. The stack also keeps separate dead-letter queues for realtime and notification failures.

### Push notifications

Push is optional. Without a platform application, devices register as `push-not-configured` and the apps show alerts while they are open.

**Android (Firebase Cloud Messaging):**

1. In the [Firebase console](https://console.firebase.google.com/), create a project and add an Android app with package `in.aura.app`. Download `google-services.json` into `mobile/` (it is git-ignored) and rebuild the app.
2. In Firebase, **Project settings → Service accounts → Generate new private key**. Keep the JSON file private.
3. Create the SNS platform application (FCM HTTP v1 uses the service-account JSON as the credential):

   ```bash
   aws sns create-platform-application --region ap-south-1 --name aura-android --platform GCM \
     --attributes PlatformCredential="$(cat firebase-service-account.json)"
   ```

4. Put the returned ARN in `cdk.json` → `stages.prod.fcmPlatformArn` and deploy. The settings function can then create device endpoints, and the notifier can publish to them.

**Apple (APNs):** the same, with `apnsPlatformArnSandbox` / `apnsPlatformArnProduction`.

## Local development

```bash
cd cloud
npm install
npm run typecheck
npm test
npm run dev
```

The local development server uses an in-memory repository and does not require an AWS account. This makes it possible to test the same trip, alert and route flows before deployment.

## Live air-quality pipeline

Readings are real-world data, not the scenario model, whenever a fresh snapshot exists:

```text
EventBridge rule (every 30 min)
  → AirIngest Lambda (functions/handlers/air-ingest.ts, logic in lib/live-data/)
      ├─ OpenAQ v3        CPCB / DPCC reference-grade stations (monitor=true), hourly PM2.5 / PM10
      ├─ data.gov.in      CPCB real-time AQI feed (secondary; de-duplicated against OpenAQ)
      ├─ Open-Meteo       CAMS air-quality model + weather (no key): fallback and 24 h forecast
      └─ NASA FIRMS       satellite fire detections (crop-residue burning upwind, landfill fires)
  → quality gates (Delhi bounds, ≤ 3 h old, fault sentinels dropped)
  → zone fusion (inverse-distance² over stations ≤ 6 km; else CAMS, labelled "modelled")
  → DynamoDB AirSnapshots (LATEST + compact 7-day history)  +  S3 archive (30-day lifecycle)
  → CloudWatch metrics + LiveDataStale alarm
```

`GET /v1/air/live` serves the latest snapshot and `GET /v1/air/history?hours=24` the recorded timeline. The public, trips, alerts and routes functions read it too, so watch alerts and cleaner-route scoring use the same live values (`simulated: false`, source `LIVE`). Snapshots older than 2 hours are ignored and the labelled scenario model takes over.

API keys are free and stored as SecureString parameters (CloudFormation cannot create these, so create them once per account):

```bash
aws ssm put-parameter --region ap-south-1 --name /aeroscope/prod/openaq-api-key      --type SecureString --value '<openaq key>'
aws ssm put-parameter --region ap-south-1 --name /aeroscope/prod/data-gov-in-api-key --type SecureString --value '<data.gov.in key>'
aws ssm put-parameter --region ap-south-1 --name /aeroscope/prod/firms-map-key       --type SecureString --value '<NASA FIRMS MAP_KEY>'
# After deploying, run one ingestion instead of waiting for the schedule:
aws lambda invoke --region ap-south-1 --function-name <AirIngestFunction output> /dev/stdout
```

A missing key only disables that source; the CAMS model still produces a labelled snapshot.

Every provider call is charged to a per-provider budget (`lib/live-data/budget.ts`) held in DynamoDB and set below each provider's own limit (e.g. OpenAQ 45/min and 600/h against its 60/min and 2,000/h). When a budget is spent, or a provider answers 401/403/429, calls stop and the snapshot falls back to the remaining sources.

## Deployment

The CDK entry point is `bin/aeroscope.ts`. This CDK app is Aura's production backend; the older SAM templates in `infra/` and `watch/backend/` are superseded by it.

```bash
cd cloud
npm ci
npm run deploy:plan                       # builds the website bundle, synthesizes, uploads assets, prints change sets
bash scripts/deploy.sh --execute Data     # stateful resources
npm run deploy:plan && bash scripts/deploy.sh --execute App   # functions, API, schedule, monitoring
npm run deploy:plan && bash scripts/deploy.sh --execute Web   # website (CloudFront + Lambda)
```

Stages live in `cdk.json` (`context.stage` picks the default): **prod** runs in **ap-south-1 (Mumbai)** — the CPCB data service refuses connections from US AWS regions, and Mumbai is closest to the users. Set `webCdn: true` once the account is cleared for CloudFront (new accounts may need an AWS Support verification); until then the site is served from the Lambda function URL.

Lambda concurrency: new AWS accounts start with a low account-wide limit (10 concurrent executions in ap-south-1 here; an increase to 1,000 has been requested). The design stays within it: domain events reach their consumers through SQS with `maxConcurrency: 2`, and the website's static assets come from S3, leaving the API functions free capacity.

Three stacks: **Data** (Cognito, DynamoDB, S3 archive), **App** (Lambdas, API, EventBridge schedule and bus, AppSync Events, CloudWatch) and **Web** (Next.js on Lambda behind CloudFront). Assets go to the stage's `assetsBucket` (no CDK bootstrap needed).

Review the generated plan before executing it.
