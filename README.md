# Aura — Delhi Air Intelligence

| | |
|---|---|
| **Live prototype** | [bmad7lp4cp7i3yxud5igrpmmlm0oosbf.lambda-url.ap-south-1.on.aws](https://bmad7lp4cp7i3yxud5igrpmmlm0oosbf.lambda-url.ap-south-1.on.aws) |
| **Live 3D map** | [`/map`](https://bmad7lp4cp7i3yxud5igrpmmlm0oosbf.lambda-url.ap-south-1.on.aws/map) |
| **Public data API** | [`/v1/air/live`](https://orhskhz6q9.execute-api.ap-south-1.amazonaws.com/v1/air/live) · [`/v1/air/history`](https://orhskhz6q9.execute-api.ap-south-1.amazonaws.com/v1/air/history?hours=24) · [`/v1/health`](https://orhskhz6q9.execute-api.ap-south-1.amazonaws.com/v1/health) |
| **AWS region** | ap-south-1 (Mumbai) |
| **Idea brief & build summary** | [`docs/SUBMISSION.md`](docs/SUBMISSION.md) · technical write-up [PDF](docs/abstract/Aura-Technical-Writeup.pdf) |
| **Demo video** | 2:59, in the submission folder |

Aura is an interactive air-pollution awareness platform for Delhi.

It combines a 3D digital twin of the city with an Apple Watch companion. The goal is simple: help people understand the air around them and make safer travel decisions.

![How Aura works: government stations and satellites feed Aura on AWS, which serves a live 3D map and warnings on an Apple Watch](docs/architecture/system-architecture.png)

> Aura was first built under the working name AEROSCOPE; internal code and AWS resource names (`AeroscopeKit`, `Aeroscope-prod-*` stacks, `/aeroscope/…` parameters) still use it.

## 1. What problem are we tackling?

Every day, students, employees and travellers move through Delhi. We can see traffic, construction and busy roads, but we cannot see the polluted air we are breathing.

AQI gives us a number, but a number alone does not answer practical questions such as:

- Which areas are currently more polluted?
- Is the pollution coming from traffic, construction or another source?
- Which route could reduce our exposure?
- How can we get a warning before entering a polluted area?

Air pollution can affect the lungs and heart even when its effects are not immediately noticeable. People should not have to become experts in environmental data before they can make a better travel decision.

## 2. What are we trying to do?

Aura turns air-quality information into something people can explore and act on.

The web app shows a 3D model of Delhi with pollution zones, landmarks, roads, traffic and environmental layers. Users can select a location and see its live AQI, PM2.5 and PM10 from nearby government monitoring stations, the real weather, the station's gas readings and nearby pollution hotspots.

The Apple Watch companion brings the same idea into a daily journey. It can warn a user about poor air ahead, track a trip and suggest a cleaner route.

In short:

> We are moving from “What is the AQI?” to “How can I use this information to make a better decision?”

## 3. How did we approach the solution?

We built the project as one shared experience with three parts.

### A. A 3D city people can understand

The map is a schematic 3D digital twin of Delhi built with Next.js, React and React Three Fiber. It includes:

- Around 2,500 procedural buildings
- Roads, trees, street lights and vehicles
- Delhi landmarks such as India Gate, Red Fort, Jama Masjid, Lotus Temple and Qutub Minar
- Metro lines, trains, buses, cars, auto-rickshaws, river boats and construction sites
- Day, sunset and night lighting
- Animated traffic, clouds, pollution plumes and wind streams

The city is deliberately schematic. It is designed to make patterns easy to see rather than reproduce Delhi survey-perfectly.

### B. Live air-quality data, and where every number comes from

The map covers 17 neighbourhoods across five regions, each anchored at its real coordinates. Every 30 minutes a pipeline on AWS collects:

| Source | What it provides |
|---|---|
| **CPCB real-time AQI** (data.gov.in) | PM2.5, PM10, NO₂, SO₂, CO and O₃ from ~58 CPCB / DPCC stations in Delhi |
| **OpenAQ** | The same reference-grade stations with coordinates and units (used when fresher) |
| **CAMS via Open-Meteo** | Atmospheric-model PM forecast and current weather (wind, temperature) |
| **NASA FIRMS** | Satellite fire detections (crop-residue burning upwind, landfill fires) |

Each zone takes an inverse-distance-weighted mean of the fresh stations within 6 km. Stale (older than 3 h) and faulty readings are dropped. A zone with no fresh station uses the CAMS model and is labelled **Modelled**. AQI uses India's CPCB PM2.5 / PM10 breakpoints.

The timeline shows the last 24 hours as recorded by the pipeline and the next 24 hours of CAMS forecast, scaled to each zone's latest reading. Pollution-source markers sit at real places (traffic hubs, industrial areas, landfills, satellite-detected fires) and glow with the nearest station's matching pollutant: NO₂ for traffic, SO₂ for industry, PM2.5 for waste burning.

The same values power the map, labels, KPIs, charts, tables, watch alerts and route scoring, so no two parts of the product disagree.

### C. Alerts and cleaner routes

The watch and live dashboard can support a trip workflow:

1. Start a trip from the watch or dashboard.
2. Match the user to a Delhi zone using GPS (or the dashboard's walk mode).
3. Evaluate the current and upcoming zone.
4. Warn the user when poor air is ahead.
5. Compare the current route with an alternative route.
6. Let the user choose the route with lower estimated exposure.

The system also handles practical cases such as stale data, offline actions, duplicate requests, alert cooldowns and locations outside the modelled city.

## 4. What has been built?

### Web application

- `/` — landing page explaining the product and the watch journey
- `/map` — full-screen live 3D map (`/simulation` redirects here)
- Search for zones, landmarks, buildings and pollution sources
- Select a location and view its details in the side panel
- AQI heatmap, sources, boundaries, wind and plume layers
- Real timeline: recorded hours, now, and forecast
- Per-zone station list, pollutant mix and "cleanest time in the next 12 h"
- Day, sunset, night and automatic lighting modes
- Responsive desktop and mobile layouts

### Apple Watch and iPhone companion

- AQI home screen with zone, PM2.5 and data-status information
- Trip start, pause, resume and end flows
- Poor-air alerts with haptics and health guidance
- Cleaner-route suggestions and route selection
- Trip exposure summary, including average and peak exposure
- Alert preferences, sensitive-group settings and look-ahead distance
- Offline action queue with later synchronization
- iPhone companion for settings, pairing and demo controls

### Backend and live mode

- User sign-in and session handling
- Trip and alert APIs
- Watch pairing
- Position evaluation and zone matching
- Route comparison
- Realtime updates and polling fallback
- Push-notification integration
- One trip engine shared by the AWS backend and the local development server

## 5. How AWS came into the picture

The 3D city is useful on its own, but the web app and Apple Watch need a shared backend. AWS gives the project a place to store data, run the decision-making logic and connect devices.

### What each AWS service does

- **AWS Lambda (web) + Amazon S3:** Runs the Next.js website (Lambda function URL with response streaming); static build assets are served from S3. CloudFront is ready to switch on once the new account is cleared for it.
- **Amazon Cognito:** Signs users in and keeps user trip data associated with the right account.
- **Amazon API Gateway:** Provides secure HTTP endpoints for the web app, iPhone and watch.
- **AWS Lambda:** Runs the application logic for trips, AQI evaluation, alerts and route comparison.
- **Amazon DynamoDB:** Stores the latest live snapshot and its 7-day history, trips, alerts, preferences and selected routes.
- **Amazon S3:** Archives every ingested snapshot (station observations included) for audit and analysis.
- **AWS Systems Manager Parameter Store:** Holds the data-provider API keys as encrypted SecureStrings.
- **Amazon Location Service:** Provides route candidates and geographic routing information.
- **Amazon EventBridge:** Runs the 30-minute ingestion schedule and routes domain events (alerts, route changes, trip updates) to their consumers.
- **Amazon SQS:** Buffers those events so the realtime publisher and notifier process them in batches with bounded concurrency; dead-letter queues keep failures.
- **Amazon SNS and APNs:** Deliver pollution alerts to Apple devices when configured.
- **AWS AppSync Events:** Sends realtime trip, avatar, alert and route updates to subscribed clients.
- **Amazon CloudWatch:** Provides logs, metrics and alarms for monitoring the system.
- **AWS IAM:** Controls which services can access which resources.
- **AWS CDK and CloudFormation:** Define the infrastructure as code so it can be recreated consistently.

AWS is what makes Aura a live system rather than a static visualisation: it collects real air-quality data around the clock and serves it to every device. Instead of every client calculating and storing its own state, the backend can evaluate trips centrally and share the result with the web dashboard, iPhone and watch.

Everything runs from one AWS CDK app in [`cloud/`](cloud/README.md): three stacks (Data, App, Web) deployed through reviewed CloudFormation change sets. For the full architecture and a file-by-file guide, see [`docs/aws-integration.md`](docs/aws-integration.md).

## 6. Architecture

Two diagrams: what the system does, and how it runs on AWS. Both are generated from [`docs/architecture/gen_iso.py`](docs/architecture/gen_iso.py) (`python3 docs/architecture/gen_iso.py`).

### System: from a government station to your wrist

![System architecture](docs/architecture/system-architecture.png)

1. **Measure.** Delhi's government stations (CPCB / DPCC) report PM2.5, PM10 and gases; OpenAQ adds units.
2. **Add context.** NASA FIRMS satellites flag fires; the CAMS model (via Open-Meteo) adds wind and a forecast.
3. **Fuse and keep.** Every 30 minutes Aura maps the stations onto 17 neighbourhoods and keeps the history.
4. **Show.** The 3D map colours each neighbourhood and lists the stations behind it.
5. **Track.** On a trip the watch sends its position; Aura finds the zone.
6. **Warn.** Poor air ahead taps the wrist, with a route that cuts exposure.
7. **Share.** A paired watch appears live on the signed-in map.

### AWS: serverless, in Mumbai

![AWS architecture](docs/architecture/aws-architecture.png)

1. **Pull.** EventBridge starts the AirIngest Lambda every 30 minutes; provider keys come from SSM Parameter Store, and every call is charged to a budget in DynamoDB first.
2. **Store.** The fused snapshot goes to DynamoDB (latest + 7-day history) and S3 (archive of every snapshot).
3. **Read.** API Gateway → Lambda reads one DynamoDB item; users never reach a data provider.
4. **Browse.** The Next.js site runs on Lambda (static assets on S3) and calls the API.
5. **Trip.** The watch calls the API with a Cognito token; Amazon Location supplies road routes, which Aura scores by exposure.
6. **Emit.** Trip and alert events go through EventBridge into SQS, processed in small batches with dead-letter queues.
7. **Sync.** AppSync Events moves the watch live on the signed-in dashboard.
8. **Notify.** SNS pushes alerts to the watch through APNs (when configured). CloudWatch dashboards and 15 alarms watch all of it.

### Current deployment status

Aura is deployed on AWS in ap-south-1 (Mumbai), next to its users and to the CPCB data service (which does not accept connections from US AWS regions). Three CDK stacks run it: Data, App and Web; deployment steps are below. For local development the Next.js server runs the same ingestion library, so a laptop shows the same live data. A What-if mode (scenario simulator) is available as a clearly labelled option, and as the fallback if every live source is unreachable.

The project also includes a local watch backend for testing trips, alerts, routes and realtime events without deploying AWS.

## 7. Future scope

- Pollution-aware route candidates: ask Amazon Location for routes through cleaner neighbourhoods (waypoints), not only its standard alternatives.
- CloudFront and a custom domain (pending AWS account verification), and push alerts through SNS / APNs (needs an Apple developer account).
- More cities: the pipeline is city-agnostic (`lib/live-data/city.ts`); a new city needs its zones and a map.
- Longer history and seasonal comparisons from the S3 archive (for example with Athena).
- Health-aware advice for sensitive groups, a watch-face complication and HealthKit workouts.
- More languages and accessibility improvements.

## 8. Setup for someone else

### Requirements

- Node.js 22 or newer
- npm
- Xcode 26 or newer for the Apple Watch project
- AWS CLI and an AWS account for the backend (CDK is installed with `cloud/`)

### Run the web app

```bash
npm install
npm run dev
```

Then open [http://localhost:3000](http://localhost:3000).

Useful commands:

```bash
npm run build       # Create a production build
npm start           # Serve the production build
npm run typecheck   # Run TypeScript checks
npm run lint        # Run ESLint
npm test            # Run web tests
```

For live data locally, copy `.env.example` to `.env.local` and add the free keys (OpenAQ, data.gov.in, optional NASA FIRMS). Without keys the app still shows the keyless CAMS model, labelled Modelled.

### Explore the simulation

- Mouse: drag to pan, right-drag to rotate, scroll to zoom, click to select
- Touch: one finger pans, pinch zooms and rotates, tap selects
- Keyboard: `WASD`/arrow keys pan, `Q`/`E` rotate, `+`/`-` zoom, `/` search, `Esc` deselects

### Run the local watch backend

```bash
cd watch/backend
npm install
npm run dev
```

The local backend runs at `http://localhost:8787` and uses in-memory demo data.

To run the native watch app:

1. Open `watch/AeroscopeWatch.xcodeproj` in Xcode.
2. Select the `AeroscopeWatch` scheme and an Apple Watch simulator.
3. Run the app.
4. Open Settings → Data → Demo, or choose **Try Demo**.
5. Start a trip to **Red Fort Precinct**.

The deterministic demo journey can be advanced manually or allowed to move automatically. At India Gate, it produces a poor-air warning for Connaught Place and offers a cleaner route through Yamuna Riverfront.

### Deploy to AWS

Aura runs on AWS: the CDK app in [`cloud/`](cloud/README.md) is the production backend (ingestion pipeline, data API, trips, alerts, routes, identity, realtime and monitoring).

```bash
# 1. API keys for the data providers (once per account, encrypted in SSM)
aws ssm put-parameter --region ap-south-1 --name /aeroscope/prod/openaq-api-key      --type SecureString --value '<key>'
aws ssm put-parameter --region ap-south-1 --name /aeroscope/prod/data-gov-in-api-key --type SecureString --value '<key>'
aws ssm put-parameter --region ap-south-1 --name /aeroscope/prod/firms-map-key       --type SecureString --value '<key>'

# 2. Backend + website (three stacks: Data, App, Web)
cd cloud && npm ci
npm run deploy:plan                     # builds the site, synthesizes, prints every change set
bash scripts/deploy.sh --execute Data   # then App, then Web
```

The Web stack wires the API URL into the website automatically; its `WebUrl` output is the public site. Full details: [`cloud/README.md`](cloud/README.md) and [`docs/aws-integration.md`](docs/aws-integration.md).

## 9. Project structure

```text
app/          Next.js pages and API routes
components/   3D world, dashboard, landing page and watch/live panels
data/         Zones (real coordinates), landmarks, regions, real pollution hotspots, What-if baselines
lib/          AQI logic, live-data pipeline, What-if engine, city generator and integrations
store/        Zustand state for simulation and live trip data
infra/        First SAM data API (superseded) and the website packaging script
cloud/        AWS CDK app: live-data ingestion, API, trips, alerts, routes, website hosting
watch/        Apple Watch app, iPhone companion and watch backend
types/        Shared TypeScript data types
```

## 10. Data and product limitations

- Station readings are CPCB's real-time feed, which is published before quality control; Aura drops stale and obviously faulty values but cannot correct sensor bias.
- Zone values are interpolated from stations within 6 km; zones without a fresh station use the CAMS model and are labelled Modelled.
- Forecasts are the CAMS atmospheric model scaled to current readings, not a bespoke forecast model.
- Source markers show real places and the nearest station's matching pollutant; they indicate likely contributors, not an emissions inventory or source apportionment.
- The 3D city is schematic, not survey-accurate. Plumes, haze and wind streams are visual cues driven by the measured AQI and real wind, not a dispersion model.
