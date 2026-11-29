# Aura — Campus to Cloud submission

## Links

| | |
|---|---|
| Live prototype | https://bmad7lp4cp7i3yxud5igrpmmlm0oosbf.lambda-url.ap-south-1.on.aws |
| Live 3D map | https://bmad7lp4cp7i3yxud5igrpmmlm0oosbf.lambda-url.ap-south-1.on.aws/map |
| Public data API (AWS) | https://orhskhz6q9.execute-api.ap-south-1.amazonaws.com/v1/air/live |
| Recorded history (AWS) | https://orhskhz6q9.execute-api.ap-south-1.amazonaws.com/v1/air/history?hours=24 |
| Code repository | https://github.com/VirusHacks/Aura |
| AWS region | ap-south-1 (Mumbai) |

## Idea brief

**The problem.** Delhi's air is usually reported as one city-wide number, but pollution is not even: right now one neighbourhood can read AQI 270 while another, a few kilometres away, reads 415. People choose how and when to cross the city without seeing that difference, and the people most exposed — commuters, delivery workers, cyclists, students, people with asthma or heart disease — have the least information.

**Who it is for.** Anyone moving through Delhi, starting with daily commuters and people sensitive to air pollution.

**How it works.** Aura collects readings from Delhi's government monitoring stations (CPCB / DPCC) every 30 minutes on AWS, maps them onto 17 neighbourhoods and shows them on an interactive 3D map of the city:

- every neighbourhood's current AQI, the stations it comes from and their gas readings (NO₂ points to traffic, SO₂ to industry and fuel burning);
- the last 24 hours as recorded and the next 24 hours of forecast, with the cleanest time to travel;
- real pollution hotspots (traffic hubs, industrial areas, landfills) and fires seen by satellite;
- an Apple Watch companion that warns before you walk into poor air and compares your route with alternatives by pollution exposure.

A clearly labelled What-if mode lets anyone explore how the city responds to weather and time of day.

**Impact.** It turns "the AQI is 350" into decisions a person can act on: which area to avoid, which route exposes you less, when to leave. Everything is labelled with where it came from, so people can trust it.

## Build summary

**Data.** Four sources, all free: CPCB real-time AQI (data.gov.in), OpenAQ (the same reference stations, with units), the CAMS atmospheric model and weather via Open-Meteo, and NASA FIRMS satellite fire detections. Readings older than 3 hours, outside Delhi or showing sensor faults are dropped; each neighbourhood takes a distance-weighted mean of stations within 6 km, and falls back to the CAMS model (labelled "modelled") when no station is near.

**AWS services and why.**

| Service | Why we use it |
|---|---|
| Amazon EventBridge | Runs ingestion every 30 minutes; routes trip and alert events |
| AWS Lambda | Ingestion, the data and trip APIs, alert and route logic, and the website itself |
| Amazon DynamoDB | Latest live snapshot, 7-day history, trips, alerts, preferences, API call budgets |
| Amazon S3 | Archive of every snapshot for audit and analysis; the website's static assets |
| AWS Systems Manager Parameter Store | Data-provider API keys as encrypted SecureStrings |
| Amazon API Gateway | Public data API and authenticated trip API for the web, iPhone and watch |
| Amazon Cognito | Sign-in on the dashboard; the watch links by a pairing code approved there (no password on the watch) |
| Amazon Location Service | Real route candidates, scored by Aura for pollution exposure |
| Amazon SQS | Buffers events so delivery is batched with bounded concurrency; dead-letter queues |
| AWS AppSync Events | Realtime updates from the watch to the dashboard |
| Amazon CloudWatch | Logs, traces, an operations dashboard and alarms (including stale live data) |
| AWS CDK / CloudFormation | All infrastructure as code: three stacks deployed through reviewed change sets |

**Decisions worth noting.**

- **Mumbai region:** CPCB's data service refuses connections from US AWS regions; ap-south-1 reaches it and is closest to users.
- **Our own rate limits:** every provider call is charged to a budget in DynamoDB set below the provider's limit; a throttled or rejected key triggers a cooldown and the app falls back to the remaining sources.
- **Honest labels:** every value on screen is marked measured, modelled, forecast or simulated.

**How it was built.** Next.js and React Three Fiber for the 3D city, TypeScript Lambdas shared with the web app, SwiftUI for the watch and iPhone apps; 64 web, 76 backend, 18 watch-backend and 89 Swift tests.

## Five-minute tour for judges

1. Open the [live map](https://bmad7lp4cp7i3yxud5igrpmmlm0oosbf.lambda-url.ap-south-1.on.aws/map). The bar at the bottom shows how many neighbourhoods are measured and by how many stations.
2. Click a neighbourhood (for example Chandni Chowk): AQI, the contributing stations with distances, the station's NO₂ / SO₂ / CO readings, and the cleanest time in the next 12 hours.
3. Drag the timeline: grey is recorded history, the accent colour is forecast.
4. Open **Sources**: each hotspot shows the measured signal behind it.
5. Switch to **WHAT-IF** to explore simulated weather scenarios; switch back to **LIVE** for real data.
6. Check the raw data behind the map at [`/v1/air/live`](https://orhskhz6q9.execute-api.ap-south-1.amazonaws.com/v1/air/live).

## Demo video outline (under 3:00)

| Time | Scene |
|---|---|
| 0:00–0:25 | The problem: one city-wide AQI hides a 150-point spread across neighbourhoods |
| 0:25–1:15 | Live map: measured neighbourhoods, stations, gas readings, forecast and cleanest time |
| 1:15–1:55 | Apple Watch: start a trip, poor-air warning ahead, compare a cleaner route |
| 1:55–2:35 | AWS: the 30-minute pipeline, CloudWatch dashboard, S3 archive, Mumbai region |
| 2:35–2:55 | Impact and next steps (more cities, pollution-aware routing) |

## Limits we state openly

- CPCB's live feed is published before quality control; we drop faulty readings but cannot correct sensor bias.
- Forecasts are the CAMS model scaled to current readings, not our own forecasting model.
- The 3D city is schematic; plumes and haze are visual cues, not a dispersion model.
- Push notifications to the watch need an Apple developer account; in-app alerts work today.
