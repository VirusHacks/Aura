# Aura — Air Intelligence for Major Indian Cities

| | |
|---|---|
| **Live prototype** | [bmad7lp4cp7i3yxud5igrpmmlm0oosbf.lambda-url.ap-south-1.on.aws](https://bmad7lp4cp7i3yxud5igrpmmlm0oosbf.lambda-url.ap-south-1.on.aws) |
| **Live 3D maps** | [`/map` (Delhi)](https://bmad7lp4cp7i3yxud5igrpmmlm0oosbf.lambda-url.ap-south-1.on.aws/map) · [`/map/mumbai` (Mumbai)](https://bmad7lp4cp7i3yxud5igrpmmlm0oosbf.lambda-url.ap-south-1.on.aws/map/mumbai) |
| **Public data API** | [`/v1/air/live`](https://orhskhz6q9.execute-api.ap-south-1.amazonaws.com/v1/air/live) · [`/v1/air/live?city=mumbai`](https://orhskhz6q9.execute-api.ap-south-1.amazonaws.com/v1/air/live?city=mumbai) · [`/v1/air/history`](https://orhskhz6q9.execute-api.ap-south-1.amazonaws.com/v1/air/history?hours=24) · [`/v1/health`](https://orhskhz6q9.execute-api.ap-south-1.amazonaws.com/v1/health) |
| **Android app** | [`mobile/`](mobile/README.md): Air, Map, 3D, Commute and Settings for Delhi and Mumbai (`npm run apk`) |
| **AWS region** | ap-south-1 (Mumbai) |
| **Idea brief & build summary** | [`docs/SUBMISSION.md`](docs/SUBMISSION.md) · [`docs/mumbai.md`](docs/mumbai.md) · technical write-up [PDF](docs/abstract/Aura-Technical-Writeup.pdf) |
| **Demo video** | 2:59, in the submission folder |

Aura is an interactive air-pollution awareness platform built for major Indian cities — live today for **Delhi** and **Mumbai**, and engineered on a city-agnostic architecture ready to scale across India.

It combines interactive 3D city digital twins with an Android app and an Apple Watch / iPhone companion. The goal is simple: help people understand the air around them and make safer travel decisions.

![How Aura works: government stations and satellites feed Aura on AWS, which serves a live 3D map and warnings on an Apple Watch](docs/architecture/system-architecture.png)

> Aura was first built under the working name AEROSCOPE; internal code and AWS resource names (`AeroscopeKit`, `Aeroscope-prod-*` stacks, `/aeroscope/…` parameters) still use it.

## 1. What problem are we tackling?

Every day, millions of students, commuters and travellers move through major Indian cities like Delhi and Mumbai. We can see traffic, construction and busy roads, but we cannot see the polluted air we are breathing.

AQI gives us a number, but a number alone does not answer practical questions such as:

- Which areas are currently more polluted?
- Is the pollution coming from traffic, construction or another source?
- Which route could reduce our exposure?
- How can we get a warning before entering a polluted area?

Air pollution can affect the lungs and heart even when its effects are not immediately noticeable. People should not have to become experts in environmental data before they can make a better travel decision.

## 2. What are we trying to do?

Aura turns air-quality information into something people can explore and act on.

The web app shows interactive 3D models of **Delhi** and **Mumbai** with pollution zones, landmarks, roads, transit, traffic and environmental layers. Users can switch cities, select any neighbourhood and see its live AQI, PM2.5 and PM10 from nearby government monitoring stations, real weather, gas readings and nearby pollution hotspots.

The **Android app** and **Apple Watch / iPhone companion** bring the same live intelligence into a daily commute — warning users about poor air ahead, tracking trips and suggesting cleaner routes.

In short:

> We are moving from “What is the AQI?” to “How can I use this information to make a better decision?”

## 3. How did we approach the solution?

We built the project as one shared multi-city experience with three parts.

### A. 3D cities people can understand

Built with Next.js, React and React Three Fiber, Aura currently ships two live 3D city digital twins (switchable from the top city menu):

- **Delhi (`/map`)** — a schematic 3D digital twin designed to make pollution patterns immediately readable:
  - Around 2,500 procedural buildings, roads, trees, street lights and animated traffic
  - Landmarks including India Gate, Red Fort, Jama Masjid, Lotus Temple and Qutub Minar
  - Metro lines, trains, buses, cars, auto-rickshaws, river boats and construction sites
  - Day, sunset and night lighting, clouds, pollution plumes and wind streams
- **Mumbai (`/map/mumbai`)** — a real-geography 3D digital twin built from OpenStreetMap and AWS Terrain Tiles (details in [`docs/mumbai.md`](docs/mumbai.md)):
  - Coastline, creeks, lakes, 117.7k building footprints, 13.8k major roads and 944 rail ways
  - 26 landmarks including Gateway of India, Taj Mahal Palace, CSMT, Bandra–Worli Sea Link, BKC, Haji Ali and IIT Bombay
  - Suburban trains (Western, Central, Harbour), metro, monorail, ferries and Queen's Necklace night lighting

### B. Live air-quality data, and where every number comes from

Aura covers **Delhi (17 neighbourhoods across 5 regions)** and **Mumbai (51 land-only Voronoi neighbourhoods across 8 regions)**, each anchored at its real coordinates on a city-agnostic pipeline (`lib/live-data/city.ts`) built to support additional Indian cities. Every 30 minutes a pipeline on AWS collects:

| Source | What it provides |
|---|---|
| **CPCB real-time AQI** (data.gov.in) | PM2.5, PM10, NO₂, SO₂, CO and O₃ from government monitoring stations (~60+ CPCB / DPCC stations in Delhi, ~30+ CPCB / MPCB stations in Mumbai) |
| **OpenAQ** | Reference-grade stations with coordinates and units (used when fresher) |
| **CAMS via Open-Meteo** | Atmospheric-model PM forecast and current weather (wind, temperature) |
| **NASA FIRMS** | Satellite fire detections (crop-residue burning upwind, industrial/landfill fires) |

Each zone takes an inverse-distance-weighted mean of the fresh stations within 6 km. Stale (older than 3 h) and faulty readings are dropped. A zone with no fresh station uses the CAMS model and is labelled **Modelled**. AQI uses India's CPCB PM2.5 / PM10 breakpoints.

The timeline shows the last 24 hours as recorded by the pipeline and the next 24 hours of CAMS forecast, scaled to each zone's latest reading. Pollution-source markers sit at real places (traffic hubs, industrial areas, landfills, satellite-detected fires) and glow with the nearest station's matching pollutant: NO₂ for traffic, SO₂ for industry, PM2.5 for waste burning.

The same values power the 3D maps, labels, KPIs, charts, tables, Android app, watch alerts and route scoring, so no two parts of the product disagree.

### C. Alerts and cleaner routes

The Android app, Apple Watch and live web dashboard share one trip workflow across Delhi and Mumbai:

1. Start a trip from the Android app, watch or dashboard.
2. Match the user to a city zone using GPS (or the dashboard's walk mode).
3. Evaluate the current and upcoming zone.
4. Warn the user when poor air is ahead.
5. Compare the current route with an alternative route.
6. Let the user choose the route with lower estimated exposure.

The system also handles practical cases such as stale data, offline actions, duplicate requests, alert cooldowns and locations outside the modelled city.

## 4. What has been built?

### Web application

- `/` — landing page explaining the product and the commute journey
- `/map` — full-screen live 3D map of Delhi (`/simulation` redirects here)
- `/map/mumbai` — full-screen live 3D map of Mumbai (with city switcher in the header)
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

### Android app

- Air: the zone you are in with its AQI, health advice, provenance, pollutants, 24 h forecast and city KPIs
- Map: every zone on a free basemap, coloured by AQI, PM2.5, PM10 or NO₂
- 3D: interactive 3D view of Delhi and Mumbai right inside the app
- Commute: trips with poor-air alerts (notifications), cleaner-route comparison and exposure summary
- Delhi and Mumbai, sign-in with the same Aura account, Firebase push when configured
- Built with Expo; shares the website's TypeScript instead of copying it (see [`mobile/README.md`](mobile/README.md))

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

The 3D cities are useful on their own, but the web app, Android app, iPhone and Apple Watch need a shared, always-on backend. AWS collects live air-quality data around the clock, runs the trip and routing logic centrally, and syncs state across every device from **`ap-south-1` (Mumbai)** — close to Indian users and able to reach CPCB servers directly.

### AWS components at a glance

| Category | AWS Component | Role in Aura | CDK Stack |
|---|---|---|---|
| **Identity & Security** | **AWS IAM** | Enforces least-privilege access so each Lambda only reads/writes the exact tables, buckets, queues and parameters it needs. | All stacks |
| **Identity & Security** | **Amazon Cognito** | Manages user accounts across 4 app clients (**Web**, **iOS**, **Android**, and **Apple Watch** via a custom pairing-code challenge) and issues JWTs for API access. | `Data` |
| **Identity & Security** | **AWS SSM Parameter Store** | Stores OpenAQ, data.gov.in (CPCB) and NASA FIRMS API keys as encrypted `SecureString` parameters, fetched at runtime by `AirIngest` (never in code or bundles). | `App` |
| **Compute & APIs** | **Amazon API Gateway (HTTP API)** | Exposes public (`/v1/air/live`, `/v1/air/history`, `/v1/city`) and Cognito JWT-protected (`/v1/trips`, `/v1/alerts`, `/v1/routes/compare`) endpoints with throttling and CORS. | `App` |
| **Compute & APIs** | **AWS Lambda (Backend & Ingest)** | Runs serverless TypeScript handlers for 30-minute multi-city ingestion (`AirIngest`), public reads, trips, alerts, cleaner-route scoring, realtime publishing and push delivery. | `App` / `Data` |
| **Compute & APIs** | **AWS Lambda (Web) + Lambda Web Adapter** | Runs the standalone Next.js web app serverlessly behind a Lambda Function URL with response streaming. | `Web` |
| **Storage & Delivery** | **Amazon DynamoDB** | Pay-per-request NoSQL storage across 6 tables: `AirSnapshots` (`LATEST` + 7-day history + provider API rate budgets), `Trips`, `Alerts`, `Users`, `Pairing` and `Idempotency`. | `Data` |
| **Storage & Delivery** | **Amazon S3** | Two buckets: archives every ingested raw snapshot JSON for 30 days (`AirArchive`), and serves hashed Next.js static assets (`/_next/static/*`) so page loads cost one Lambda invocation. | `Data` / `Web` |
| **Storage & Delivery** | **Amazon CloudFront** | Optional global CDN (including India edge locations) ready to sit in front of the Web Lambda and cache static assets via a single `webCdn` flag. | `Web` |
| **Events & Realtime** | **Amazon EventBridge** | Runs the 30-minute `AirIngest` schedule and routes domain events (`trip.location.updated`, `alert.created`, route changes) on a custom bus without coupling services. | `App` |
| **Events & Realtime** | **Amazon SQS (+ DLQs)** | Buffers event bursts into small batches with bounded concurrency (`maxConcurrency: 2`) so background delivery never starves API capacity; dead-letter queues retain failed messages. | `App` |
| **Events & Realtime** | **AWS AppSync Events** | Managed WebSockets pushing live trip positions, alerts and route changes to each signed-in user's private channel on the 3D web dashboard. | `App` |
| **Events & Realtime** | **Amazon SNS** | Delivers push alerts to Apple devices (APNs) and Android devices (FCM) when configured, and emails operators when CloudWatch alarms fire. | `App` |
| **Maps & Routing** | **Amazon Location Service** | Supplies real road-route candidates (`geo-routes:CalculateRoutes`) that Aura scores in AQI-minutes to recommend cleaner commutes. | `App` |
| **Observability** | **Amazon CloudWatch & X-Ray** | Structured JSON logs, distributed traces, an operations dashboard and 15+ alarms — including `LiveDataStale` if ingestion fails for 90 minutes. | `App` |
| **Infrastructure as Code** | **AWS CDK & CloudFormation** | Defines all three stacks (`Data`, `App`, `Web`) in TypeScript inside [`cloud/`](cloud/README.md), deployed through reviewed CloudFormation change sets. | All stacks |

AWS is what makes Aura a live, multi-city system rather than a static visualisation: instead of every client polling external APIs or managing its own state, the serverless backend ingests once per city and shares live readings, alerts and routes across the web dashboard, Android app, iPhone and Apple Watch.

Everything runs from one AWS CDK app in [`cloud/`](cloud/README.md): three stacks (`Data`, `App`, `Web`) deployed through reviewed CloudFormation change sets. For the full architecture and a file-by-file guide, see [`docs/aws-integration.md`](docs/aws-integration.md).

## 6. Architecture

Two diagrams: what the system does, and how it runs on AWS. Both are generated from [`docs/architecture/gen_iso.py`](docs/architecture/gen_iso.py) (`python3 docs/architecture/gen_iso.py`).

### System: from a government station to your wrist and phone

![System architecture](docs/architecture/system-architecture.png)

1. **Measure.** Government stations (CPCB / DPCC in Delhi, CPCB / MPCB in Mumbai) report PM2.5, PM10 and gases; OpenAQ adds coordinates and units.
2. **Add context.** NASA FIRMS satellites flag fires; the CAMS model (via Open-Meteo) adds wind and a 24-hour forecast.
3. **Fuse and keep.** Every 30 minutes Aura maps stations concurrently onto Delhi's 17 and Mumbai's 51 neighbourhoods and keeps 7-day history.
4. **Show.** The 3D web maps and Android app colour each neighbourhood and list the stations behind it.
5. **Track.** On a commute the phone or watch sends its position; Aura matches the city zone.
6. **Warn.** Poor air ahead alerts the user, with a route that cuts AQI-minute exposure.
7. **Share.** A paired watch or phone appears live on the signed-in 3D map.

### AWS: serverless, in Mumbai

![AWS architecture](docs/architecture/aws-architecture.png)

1. **Pull.** EventBridge starts the `AirIngest` Lambda every 30 minutes for all configured cities; provider keys come from SSM Parameter Store, and every call is charged to a shared budget in DynamoDB first.
2. **Store.** Each city's fused snapshot goes to DynamoDB (latest + 7-day history) and S3 (archive of every snapshot).
3. **Read.** API Gateway → Lambda reads one DynamoDB item per city; users never reach a data provider.
4. **Browse.** The Next.js site runs on Lambda (static assets on S3) and calls the API for `/map` and `/map/mumbai`.
5. **Trip.** The Android app, iPhone or Apple Watch calls the API with a Cognito token; Amazon Location supplies road routes, which Aura scores by exposure.
6. **Emit.** Trip and alert events go through EventBridge into SQS, processed in small batches with dead-letter queues.
7. **Sync.** AppSync Events moves the active commuter live on the signed-in 3D dashboard.
8. **Notify.** SNS pushes alerts via APNs / FCM (when configured). CloudWatch dashboards and 15+ alarms watch all of it.

### Current deployment status

Aura is deployed on AWS in ap-south-1 (Mumbai), next to its users and to the CPCB data service (which does not accept connections from US AWS regions). Three CDK stacks run it: Data, App and Web; deployment steps are below. For local development the Next.js server runs the same ingestion library, so a laptop shows the same live data. A What-if mode (scenario simulator) is available as a clearly labelled option, and as the fallback if every live source is unreachable.

The project also includes a local watch backend for testing trips, alerts, routes and realtime events without deploying AWS.

## 7. Future scope

- Pollution-aware route candidates: ask Amazon Location for routes through cleaner neighbourhoods (waypoints), not only its standard alternatives.
- CloudFront and a custom domain (pending AWS account verification), plus production push alerts through SNS / APNs and Firebase Cloud Messaging (FCM).
- More major Indian cities (such as Bengaluru, Kolkata, Chennai, Hyderabad and Pune): the pipeline is city-agnostic (`lib/live-data/city.ts`), already ingesting Delhi and Mumbai concurrently — each new city only needs its zone geometry and map config.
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
mobile/       Android app (Expo): Air, Map, Commute and Settings
types/        Shared TypeScript data types
```

## 10. Data and product limitations

- Station readings are CPCB's real-time feed, which is published before quality control; Aura drops stale and obviously faulty values but cannot correct sensor bias.
- Zone values are interpolated from stations within 6 km; zones without a fresh station use the CAMS model and are labelled Modelled.
- Forecasts are the CAMS atmospheric model scaled to current readings, not a bespoke forecast model.
- Source markers show real places and the nearest station's matching pollutant; they indicate likely contributors, not an emissions inventory or source apportionment.
- Delhi's 3D city is schematic, not survey-accurate. Mumbai's 3D city uses OpenStreetMap footprints and AWS Terrain Tiles, with untagged building heights estimated and labelled `ESTIMATED HEIGHT`. Plumes, haze and wind streams are visual cues driven by the measured AQI and real wind, not a dispersion model.
