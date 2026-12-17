# Mumbai commute: trips, alerts and cleaner routes for Mumbai

Status: approved in conversation, 17 Dec 2026. First of three pieces of work
(this, then the Android app, then Android sign-in and push), deployed together
at the end.

## Why

Aura is going to Android phones, and Mumbai is a launch city. Today Mumbai has
readings only (live, history, zones). Trips, "poor air ahead" alerts and cleaner
routes run only in Delhi, so a Mumbai user could see the air but not use the
commute features, which are the most distinctive part of the product.

## Goals

- Start a trip in Mumbai, from GPS or by picking zones, and get the same trip
  tracking, exposure summary, alerts and cleaner-route comparison as Delhi.
- Every Mumbai number comes from the live pipeline. Nothing is invented.
- Delhi behaviour, the watch app and existing web clients are unchanged.

## Non-goals

- Commute features on the Mumbai 3D web map (no avatar or trip panel there).
- Mumbai in the Apple Watch app.
- A simulated or demo model for Mumbai.

## Anti-goals (a failure even if it works)

- A Mumbai zone with no reading shown or scored as clean air.
- An alert raised from Mumbai data older than 2 hours.
- A request for one city answered with the other city's zones or readings.

## Approaches considered

1. **Make the backend city-aware, with Mumbai as a live-only city (chosen).**
   One code path for both cities. Delhi keeps its scenario-model fallback;
   Mumbai has none, so with no fresh value a zone has no reading.
2. **Give Mumbai synthetic baselines** so it reuses Delhi's scenario model.
   Least code, but it invents Mumbai values. That breaks the rule the Mumbai
   work was built on (`data/mumbai-zones.ts`: "No AQI values live here").
   Rejected.
3. **Separate Mumbai-only endpoints.** Duplicates the trip and alert logic, and
   every client has to branch by city. Rejected.

## Design

**City per request.** `loadCity(ctx)` becomes `loadCity(ctx, cityId)`. Delhi is
built as today (zone table or bundled demo dataset, plus `ctx.air`). Mumbai is
built from bundled zone data and `ctx.airFor("mumbai")`, and is marked
`liveOnly`. Cities are cached separately.

**Mumbai zone data (generated, committed).** A script reads the Mumbai pipeline's
outputs (`public/geo/mumbai/zones.json` and its zone raster) and writes
`data/mumbai-commute.ts`. That file holds each zone's world position and
radius (the same coordinates as the 3D Mumbai scene) and the neighbour links,
where two zones are neighbours when their land-only Voronoi cells touch. WGS84
anchors come from `data/mumbai-zones.ts`. The Lambda never reads `public/`.

**Which city a trip is in.**
- `TripRecord` gains `city` (default `"delhi"` when reading older records).
- On trip creation, the city comes from (in order): an explicit `city` field,
  then the origin or destination zone id, then the first GPS fix (inside the
  city's bounding box in `lib/live-data/city.ts`). A request that mixes zones
  from two cities is a 400.
- Every position, alert and route call for that trip uses the trip's city.
- Outside both cities, the message names the nearest covered zone in either
  city instead of saying "Outside Delhi coverage".

**When a Mumbai zone has no fresh reading** (the snapshot is more than 2 hours
old, `LIVE_MAX_AGE_MS`, or the zone is UNAVAILABLE):
- The position is still matched and the trip keeps running. Time in that zone
  counts toward the trip but not toward exposure, which already tracks
  `knownSeconds` separately.
- The evaluation returns `reading: null` with suppression `"stale-data"`. No
  alert is raised and no look-ahead alert is raised for an unknown next zone.
  Clients show "No fresh reading for this area".
- Route comparison never treats an unknown zone as clean. If either end of the
  route has no reading, it answers 503 "No fresh readings to compare routes".
  Otherwise unknown zones are avoided by the cleaner route and listed on the
  result as "no reading". *(My call; see below.)*

**Public read endpoints** `/v1/city`, `/v1/air-quality/zones`,
`/v1/air-quality/zones/{zoneId}` and `/v1/air-quality/current` accept
`?city=` the same way `/v1/air/live` does: absent means Delhi, unknown means 400.
Mumbai answers carry no scenario-model values. *(My call: the Android app needs
Mumbai's zone list and current readings from one API.)*

**Authenticated endpoints** (`/v1/trips…`, `/v1/alerts/evaluate`,
`/v1/routes/compare`) take the city from the trip. For `/v1/alerts/evaluate`
without a trip, they take it from `?city=` or the GPS fix.

**Unchanged:** Delhi responses, keys, metrics and alarms; the watch; the dashboard;
the infrastructure. Air records are already keyed by city, so no CDK change is
needed.

## Tests

- City selection: explicit, zone id, GPS, mixed cities rejected, outside both.
- Mumbai trip end to end with a fresh snapshot: position, alert, cleaner route.
- Mumbai with a stale snapshot: trip continues, `reading: null`, `stale-data`, no
  alert, no look-ahead, route 503.
- A partly UNAVAILABLE Mumbai snapshot: unknown zones never scored as clean.
- Delhi regression: existing suites pass unchanged.
- Generated neighbour links: every Mumbai zone connected, links symmetric.

## Calls I made that you can override

- Public read endpoints take `?city=` (needed by the Android app).
- `"stale-data"` is reused as the pause reason instead of adding a new one, so
  existing clients that decode the reason don't break.
- Route comparison answers 503 when either end has no reading, and otherwise
  routes around unknown zones and labels them.
- Mumbai's neighbour links are generated once and committed, not computed at
  runtime.
