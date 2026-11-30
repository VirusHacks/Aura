# How Aura runs on AWS

![Aura on AWS](architecture/aws-architecture.png)

Aura is three CloudFormation stacks defined with AWS CDK in [`cloud/`](../cloud/), deployed in **ap-south-1 (Mumbai)**:

| Stack | What it holds |
|---|---|
| `Aeroscope-<stage>-Data` | Cognito user pool and app clients; DynamoDB tables (trips, alerts, users, idempotency, pairing, **AirSnapshots**); S3 **air-data archive** |
| `Aeroscope-<stage>-App` | Lambda functions, HTTP API (API Gateway), EventBridge bus and rules, **scheduled ingestion**, AppSync Events, Amazon Location permissions, SQS dead-letter queues, CloudWatch dashboard and alarms |
| `Aeroscope-<stage>-Web` | The website: Next.js on Lambda (Lambda Web Adapter, response streaming), assets on S3; CloudFront switches on with one flag |

```text
                 ┌──────────── every 30 min (EventBridge rule) ────────────┐
                 ▼                                                         │
  SSM Parameter Store ──keys──▶ AirIngest Lambda ──▶ CPCB (data.gov.in) · OpenAQ · Open-Meteo (CAMS) · NASA FIRMS
                                     │   (call budget per provider, in DynamoDB)
                                     ├──▶ DynamoDB AirSnapshots  (LATEST + 7-day history)
                                     ├──▶ S3 archive              (every snapshot, 30-day lifecycle)
                                     └──▶ CloudWatch metrics      (zones measured, stations, data age, failures)

  Browser ──▶ Lambda URL ──▶ Web Lambda (Next.js) ──▶ API Gateway ──▶ Public / Trips / Alerts / Routes Lambdas
  Watch / iPhone ─────────────────────────────────▶ API Gateway (Cognito JWT)        │
                                                                                      ├──▶ DynamoDB (latest live readings, user data)
                                                                                      ├──▶ Amazon Location (route candidates)
                                                                                      └──▶ EventBridge ──▶ SQS ──▶ AppSync Events (dashboard)
                                                                                                       └─▶ SQS ──▶ SNS / APNs (watch, when configured)
```

## 1. Live air-quality ingestion

A scheduled Lambda pulls every data provider, applies quality gates (Delhi bounds, ≤ 3 h old, fault sentinels dropped), fuses stations onto the 17 neighbourhoods and stores the result.

- [`cloud/functions/handlers/air-ingest.ts`](../cloud/functions/handlers/air-ingest.ts): the scheduled handler
- [`lib/live-data/`](../lib/live-data/): source adapters, fusion, forecast, source signals and timeline (shared with the web app)
- [`lib/live-data/budget.ts`](../lib/live-data/budget.ts): per-provider call caps and cooldowns, kept below each provider's own limits; counters live in DynamoDB so every Lambda container shares them
- API keys are SecureString parameters in SSM (`/aeroscope/<stage>/openaq-api-key`, `…/data-gov-in-api-key`, `…/firms-map-key`); they never appear in code, templates or the web bundle

Public reads: `GET /v1/air/live` (latest snapshot) and `GET /v1/air/history?hours=24` (recorded timeline).

## 2. Identity and user-owned state

Cognito provides identities: users sign in on the dashboard, and the watch links to the same account through a short-lived pairing code approved there. DynamoDB tables store trips, alerts, preferences, pairing records and idempotency keys, each scoped to the signed-in user.

- [`cloud/lib/data-stack.ts`](../cloud/lib/data-stack.ts)
- [`cloud/functions/handlers/auth-challenge.ts`](../cloud/functions/handlers/auth-challenge.ts)
- [`app/api/auth/[action]/route.ts`](../app/api/auth/%5Baction%5D/route.ts)

## 3. Trips, alerts and cleaner routes on live data

Trip, alert and route Lambdas read the latest live snapshot (fresh within 2 h) so the watch is warned about **measured** air ahead. Alerts are marked `LIVE`. If no fresh snapshot exists, they fall back to the labelled scenario model.

- [`cloud/functions/domain/city.ts`](../cloud/functions/domain/city.ts): live-aware readings
- [`cloud/functions/domain/evaluate.ts`](../cloud/functions/domain/evaluate.ts), [`alerts.ts`](../cloud/functions/domain/alerts.ts), [`trips.ts`](../cloud/functions/domain/trips.ts)
- [`cloud/functions/domain/routing/compare.ts`](../cloud/functions/domain/routing/compare.ts): exposure-weighted comparison; an alternative must cut AQI-minutes by ≥ 10 % on comparable data coverage
- [`cloud/functions/domain/routing/amazon-location.ts`](../cloud/functions/domain/routing/amazon-location.ts): Amazon Location route candidates

## 4. Events, realtime and notifications

State changes are published to EventBridge; rules deliver them into SQS queues, and the realtime publisher (AppSync Events → dashboard) and notifier (SNS/APNs → watch) consume those queues in batches with bounded concurrency. One trip action emits several events; the queue turns that burst into a batch instead of one concurrent Lambda per event, so delivery can never starve the API of Lambda capacity. Failed messages retry individually, then land in dead-letter queues.

- [`cloud/functions/shared/queue.ts`](../cloud/functions/shared/queue.ts): SQS batch handling with per-message failure reporting

- [`cloud/functions/services/events.ts`](../cloud/functions/services/events.ts), [`realtime.ts`](../cloud/functions/services/realtime.ts), [`push.ts`](../cloud/functions/services/push.ts)
- [`cloud/appsync/user-channel.js`](../cloud/appsync/user-channel.js)

## 5. Website hosting

The Web stack runs the Next.js standalone server on Lambda with response streaming. Hashed build assets (`/_next/static/*`) are served from an S3 bucket (`assetPrefix`), so a page view costs one Lambda invocation rather than one per script or stylesheet. With `webCdn: true` CloudFront fronts it (static assets cached at the edge, India edge locations included); while the account awaits CloudFront verification the site is served from the Lambda function URL. The server reads `AEROSCOPE_API_URL` and serves the pipeline's data to the browser.

- [`cloud/lib/web-stack.ts`](../cloud/lib/web-stack.ts)
- [`infra/web/build.sh`](../infra/web/build.sh): packages the bundle (runs automatically in `scripts/deploy.sh`)

## 6. Observability

CloudWatch holds structured JSON logs, X-Ray traces, a dashboard (live-data health, API, Lambda, alerts, routing, delivery) and alarms, including **LiveDataStale** (no successful ingestion for 90 minutes).

- [`cloud/lib/app-stack.ts`](../cloud/lib/app-stack.ts)

## Deploying

```bash
cd cloud
npm ci
npm run deploy:plan                         # builds the web bundle, synthesizes, uploads assets, prints change sets
bash scripts/deploy.sh --execute Data       # then App, then Web (each change set reviewed first)
```

Every change goes through a CloudFormation change set that is printed for review; nothing is applied without `--execute`. See [`cloud/README.md`](../cloud/README.md).

## History

Aura started with a small SAM data API in [`infra/`](../infra/) (zone baselines and saved scenarios) and a SAM watch backend in [`watch/backend/`](../watch/backend/). Both are superseded by the CDK app above and kept for reference; `watch/backend` still serves as the offline development server for the watch.
