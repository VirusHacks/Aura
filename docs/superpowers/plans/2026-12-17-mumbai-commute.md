# Mumbai Commute Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trips, "poor air ahead" alerts and cleaner-route comparison work in Mumbai, from live data only, with Delhi unchanged.

**Architecture:** `City` gains an id and a `liveOnly` flag. `loadCity(ctx, cityId)` builds Delhi as today and Mumbai from bundled zone data plus `ctx.airFor("mumbai")`. A trip records its city once and every later call uses it. When a live-only city has no fresh value for a zone, the reading is `null`, alerts are suppressed with `"stale-data"`, and exposure skips that time.

**Tech Stack:** TypeScript, Vitest, existing Lambda app code in `cloud/functions`, a Node/tsx script for the generated data.

**Spec:** `docs/superpowers/specs/2026-12-17-mumbai-commute-design.md`

## Global Constraints

- No Mumbai value is ever invented: a live-only city never falls back to `computeZoneReading`.
- Freshness limit: `LIVE_MAX_AGE_MS` (2 h) in `cloud/functions/domain/city.ts`. Do not add a second constant.
- Pause reason: reuse `"stale-data"`. Do not add a new `SuppressionReason`.
- Client copy for a missing reading: "No fresh reading for this area".
- Route comparison with no reading at either end: HTTP 503, message "No fresh readings to compare routes".
- `?city=` parsing: `cityFromParam` from `lib/cities/registry.ts` (absent → Delhi, unknown → 400).
- Delhi responses, metrics and keys stay byte-identical. The existing cloud suite (80 tests) and web suite (74 tests) stay green. The one deliberate edit is in Task 4.
- No changes under `cloud/lib` (infrastructure) or `watch/`.

## Review Focus

1. **A trip started in Mumbai gets a GPS fix in Delhi.** Expect outside-coverage for Mumbai; the trip must not silently switch city. Test in Task 4.
2. **Trip records stored before this change have no `city` field.** They are read as Delhi and keep working. Test in Task 4.
3. **`plannedZoneIds` mixes cities.** Today foreign ids are silently filtered out; now the request is a 400. Test in Task 4.
4. **The store returns a snapshot whose `city` is not the requested one.** It must never be used as Mumbai data. Test in Task 3.
5. **No Mumbai air store is configured** (`ctx.airFor` undefined, as in local dev). Zones are UNAVAILABLE and trips run without alerts. Never a 500. Test in Task 6.

---

### Task 1: Mumbai zone positions and neighbour links (generated data)

**Files:**
- Create: `scripts/mumbai/build-commute.ts`
- Create (generated, committed): `data/mumbai-commute.ts`
- Test: `lib/cities/mumbai-commute.test.ts` (web vitest at repo root)

**Interfaces:**
- Produces, in `data/mumbai-commute.ts`:
  - `export const MUMBAI_ZONE_WORLD: Readonly<Record<string, { position: [number, number]; radius: number }>>`, keyed by every id in `MUMBAI_ZONES`.
  - `export const MUMBAI_ZONE_LINKS: readonly (readonly [string, string])[]`, the same shape as Delhi's `ZONE_LINKS`.

- [ ] **Step 1: Write the failing test** `lib/cities/mumbai-commute.test.ts`:
  - `"has a world position and radius for every Mumbai zone"`: the keys of `MUMBAI_ZONE_WORLD` equal the ids of `MUMBAI_ZONES` as sets (51), and every radius is `> 0`.
  - `"links only known zones, once each, never to themselves"`: every id is in `MUMBAI_ZONES`, `a !== b`, and no pair appears twice in either order.
  - `"connects every zone"`: a BFS from `MUMBAI_ZONES[0].id` over the links reaches all 51.
- [ ] **Step 2: Run it.** `npx vitest run lib/cities/mumbai-commute.test.ts`. Expected: FAIL, cannot resolve `data/mumbai-commute`.
- [ ] **Step 3: Write `scripts/mumbai/build-commute.ts`.** It reads `public/geo/mumbai/zones.json` (`zones[].id`, `anchor`, `radius`; and `cols`, `rows`) and decodes `public/geo/mumbai/zones.png` with `decodePng` from `scripts/mumbai/lib/png.ts`. Each byte is a zone's 1-based `index` in `zones.json` order, and 0 is sea or no zone.
  - `position = anchor`, `radius = radius`.
  - Two zones are linked when any two 4-neighbouring cells hold their two different non-zero indices.
  - If the resulting graph is disconnected (zones split by creeks), repeatedly link the closest pair of anchors across components until it is connected, and print each such link (`bridged: a – b, N km`).
  - Write the file with a header comment saying it is generated and how to rerun it: `npx tsx scripts/mumbai/build-commute.ts`. Sort links by `a`, then `b`.
- [ ] **Step 4: Run the script, then the test.** Expected: the script prints a link count and any bridged pairs, and the test PASSES. Read the bridged pairs and check they are plausible (for example, across a creek, not across the harbour).
- [ ] **Step 5: Commit.** `git add scripts/mumbai/build-commute.ts data/mumbai-commute.ts lib/cities/mumbai-commute.test.ts && git commit -m "feat: generate Mumbai zone positions and neighbour links for routing"`

### Task 2: Live-only cities in the domain model

**Files:**
- Modify: `cloud/functions/domain/city.ts`
- Modify: `types/api.ts`
- Test: `cloud/test/mumbai.test.ts` (new; `describe("live-only city model")`)

**Interfaces:**
- Consumes: Task 1 exports; `MUMBAI_ZONES` (`data/mumbai-zones.ts`); `CityId` (`lib/cities/registry.ts`).
- Produces:
  - `City` gains `id: CityId; name: string; liveOnly: boolean`. `buildCity(dataset)` sets `id: "delhi", name: "Delhi", liveOnly: false`.
  - `export function buildMumbaiCity(): City`. Zones come from `MUMBAI_ZONES` plus `MUMBAI_ZONE_WORLD`. Model-only fields get neutral values that are never read: `baseAqi: 0`, `dominant: "PM2.5"`, `trafficShare: 0`, `baseTemperature: 0`, `sources: []`, `description: character`. Also `links: MUMBAI_ZONE_LINKS`, `projection: makeProjection(zones)`, and dataset `provenance: "verified"`, `sourceLabel: "Live pipeline: CPCB and OpenAQ stations, CAMS model where no station is near"`.
  - `export function cityReading(city: City, zone: CityZone, scenario: Scenario): ZoneReadingV1 | null`. For a live-only city with no live value it returns `null`; otherwise it returns `zoneReading(zone, scenario, city.dataset.provenance, city.live)`.
  - `readingsByZone(city, scenario)` leaves out zones whose `cityReading` is `null`.
  - `airQualityZone(...)` gains a parameter, `liveOnly = false`. When it is true and there is no live value, it returns `aqi: null, aqiCategory: null, pm25: null, pm10: null, source: "UNAVAILABLE", isDemo: false, provenance: "verified"`.
  - `readingsLabel`: for a live-only city with no live data, return `"No fresh reading for this area"`.
  - `types/api.ts`:
    - `DataStatus` adds `"UNAVAILABLE"`.
    - `AirQualityZone.aqi`, `aqiCategory`, `pm25` and `pm10` become `| null`.
    - `Evaluation.reading` and `CurrentReadingResponse.reading` become `ZoneReadingV1 | null`.

- [ ] **Step 1: Write failing tests** in `cloud/test/mumbai.test.ts`. Add a local helper, `mumbaiSnapshot(generatedAt, zones)`, mirroring `snapshot` in `live.test.ts` but with `city: "mumbai"`.
  - `"builds Mumbai as a live-only city with 51 zones and a projection"`: `id === "mumbai"`, `liveOnly`, `dataset.zones.length === 51`, `projection !== null`.
  - `"has no reading for a Mumbai zone without a fresh live value"`: `cityReading(withLive(buildMumbaiCity(), null), zone, scenario)` is `null`. `readingsByZone` with a snapshot holding only `mum-colaba` has size 1.
  - `"uses the live value when there is one"`: `mum-colaba` at AQI 180 gives a reading with `aqi: 180, simulated: false`.
  - `"never presents an unavailable Mumbai zone as clean"`: `airQualityZone(..., true)` with no live value gives `{ aqi: null, source: "UNAVAILABLE", isDemo: false }`.
  - `"keeps Delhi on the scenario model"`: `cityReading(DEMO_CITY, z-cc, scenario)` equals `zoneReading(z-cc, …)`.
- [ ] **Step 2: Run them.** `cd cloud && npx vitest run test/mumbai.test.ts`. Expected: FAIL, missing exports.
- [ ] **Step 3: Implement** the interfaces above in `cloud/functions/domain/city.ts` and `types/api.ts`.
- [ ] **Step 4: Run** `cd cloud && npx vitest run && npx tsc --noEmit`, then `cd .. && npx tsc --noEmit`. Expected: the new tests pass and the old ones stay green. Fix every null-handling error the typecheck reports in the files that use these types. Delhi never produces `null`, so each fix is a guard, not a behaviour change.
- [ ] **Step 5: Commit.** `git commit -am "feat: live-only city model so Mumbai readings are never invented"` (add the new test file).

### Task 3: Loading a city by id and choosing a city

**Files:**
- Create: `cloud/functions/domain/city-select.ts`
- Modify: `cloud/functions/app/context.ts` (`loadCity`)
- Modify: `cloud/functions/domain/evaluate.ts` (outside-coverage message)
- Test: `cloud/test/mumbai.test.ts` (`describe("choosing the city")`)

**Interfaces:**
- Produces:
  - `export function cityOfZone(zoneId: string): CityId | null`, by membership in `MUMBAI_ZONES` or `DEMO_DATASET.zones`.
  - `export function cityOfPoint(geo: GeoPoint): CityId`. Returns the city whose `CITY_CONFIGS[id].bbox` contains the point; outside both, the city with the nearest zone anchor.
  - `export function resolveCity(hints: { explicit?: string | null; zoneIds?: (string | null | undefined)[]; geo?: GeoPoint | null }): CityId`. Order of precedence: `explicit` (via `cityFromParam`, unknown → `badRequest("Unknown city")`), then zone ids, then geo, then `DEFAULT_CITY`. Zone ids naming two cities, or disagreeing with `explicit`, → `badRequest("Zones from different cities")`.
  - `loadCity(ctx: AppContext, cityId: CityId = "delhi"): Promise<City>`. Delhi is unchanged. Mumbai is cached as `buildMumbaiCity()`, with `withLive(..., liveCity(snapshot, now))`, where the snapshot comes from `ctx.airFor?.("mumbai").latest()`. A snapshot whose `city !== "mumbai"` is treated as null and logged with `ctx.log.warn`. A missing `airFor` or a failing store means no live data.
  - `resolveLocation` message: ``Outside ${city.name} coverage (nearest: …)`` (Delhi text unchanged).

- [ ] **Step 1: Write failing tests:**
  - `"picks the city from an explicit id, zone ids, then GPS, else Delhi"`:
    - `resolveCity({ explicit: "mumbai" })` → `"mumbai"`.
    - `resolveCity({ zoneIds: ["mum-colaba"] })` → `"mumbai"`.
    - `resolveCity({ geo: { lat: 19.07, lon: 72.87 } })` → `"mumbai"`.
    - `resolveCity({ geo: { lat: 28.63, lon: 77.21 } })` → `"delhi"`.
    - `resolveCity({})` → `"delhi"`.
  - `"rejects zones from two cities and unknown cities"`: `resolveCity({ zoneIds: ["z-cc", "mum-colaba"] })` and `resolveCity({ explicit: "pune" })` both throw `HttpError` with status 400.
  - `"loads Mumbai from its own store and ignores another city's snapshot"` (Review Focus 4): with `w.ctx.airFor = () => new MemoryAirRepo(snapshotWithCity("delhi"))`, `(await loadCity(w.ctx, "mumbai")).live` is `null`. With a Mumbai snapshot, it is set.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement** `city-select.ts` and the `loadCity` and `evaluate.ts` changes.
- [ ] **Step 4: Run** `cd cloud && npx vitest run && npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5: Commit.** `"feat: load cities by id and work out which city a request is in"`

### Task 4: Trips and alert evaluation in the trip's city

**Files:**
- Modify: `cloud/functions/domain/trips.ts` (`TripRecord.city?: CityId`, `newTrip` input `city`, `Sample.aqi: number | null`)
- Modify: `cloud/functions/app/trips.ts` (`startTrip`, `applyPosition`, `tripEvent`, `chooseRoute`, `statusOf`)
- Modify: `cloud/functions/domain/evaluate.ts` (`evaluatePosition` with a null reading)
- Modify: `cloud/functions/app/alerts.ts` (`evaluate`)
- Modify: `cloud/test/api.test.ts` (one test, see Step 1)
- Test: `cloud/test/mumbai.test.ts` (`describe("Mumbai trips")`)

**Interfaces:**
- Consumes: `resolveCity`, `loadCity(ctx, id)`, `cityReading`.
- Produces:
  - `export const tripCity = (t: Pick<TripRecord, "city">): CityId => t.city ?? "delhi"`, in `domain/trips.ts`.
  - `startTrip` takes the city from `resolveCity({ explicit: body.city, zoneIds: [destinationZoneId, origin?.zoneId, ...plannedZoneIds], geo: origin?.geo })`. Unknown planned ids are now a 400 instead of being filtered out.
  - If the trip starts with no hint at all, `city` stays unset, and the first `location` event fixes it with `resolveCity({ zoneIds: [location.zoneId], geo: location.geo })` and saves it.
  - `PositionEvaluation.reading: ZoneReadingV1 | null`. When it is `null`, the decision is `{ suppress: "stale-data" }` and `evaluateAlert` is not called. `upcoming` is `null` whenever the next zone has no reading.
  - `recordSample` with `aqi: null`: no exposure is accumulated for the interval that starts at that sample (set `lastAqi = null`), and the peak is unchanged. The zone, the position and `zonesVisited` still update.
  - `applyPosition`: threshold-crossing events are only emitted with a non-null reading. Zone-change events carry `aqi: null` and `category: null` when there is no reading.
  - `/v1/alerts/evaluate`: city = the trip's city if there is a `tripId`, else `resolveCity({ explicit: req.query.city, zoneIds: [location.zoneId], geo: location.geo })`.

- [ ] **Step 1: Write failing tests.** In `api.test.ts`, change `"rejects GPS fixes outside Delhi with outside-coverage"` to use `{ lat: 12.97, lon: 77.59 }` (Bengaluru, outside both cities), and keep its expectations. In `mumbai.test.ts`, with a `mumbaiWorld(snapshot)` helper that sets `ctx.airFor`:
  - `"starts a Mumbai trip from GPS, records the city and alerts on entry to poor air"`: a snapshot with `mum-colaba` at 260 and its neighbours at 90. Start with `origin: { geo: anchorOf("mum-colaba"), simulated: false }`. Expect status 201, `trip.city === "mumbai"`, `evaluation.reading.aqi === 260`, `alert !== null`.
  - `"keeps a Mumbai trip running without alerts when data is stale"`: the snapshot's `generatedAt` is `T0 - 3h`. Expect 201, `evaluation.reading === null`, `suppression === "stale-data"`, `alert === null`. A second location event 60 s later leaves `exposure.knownSeconds === 0`.
  - `"does not look ahead into a Mumbai zone with no reading"`: the current zone is at 90 and the next planned zone is absent from the snapshot. No alert.
  - `"refuses to switch a Mumbai trip to Delhi"` (Review Focus 1): a Mumbai trip, then a GPS location `{ lat: 28.63, lon: 77.21 }` → 404 `outside-coverage`, and the message contains "Mumbai".
  - `"reads trips stored before cities as Delhi"` (Review Focus 2): `w.trips.save` a Delhi trip record without `city`, post a location by `zoneId: "z-cc"` → 200 with a Delhi reading.
  - `"rejects planned zones from two cities"` (Review Focus 3): `plannedZoneIds: ["z-cc", "mum-colaba"]` → 400.
  - `"evaluates a Mumbai position without a trip"`: `POST /v1/alerts/evaluate?city=mumbai` with `zoneId: "mum-colaba", simulated: true` → `reading.zoneId === "mum-colaba"`.
- [ ] **Step 2: Run them.** Expected: the new tests FAIL; the edited Delhi test PASSES once Task 3's coverage message is in.
- [ ] **Step 3: Implement** the interfaces above.
- [ ] **Step 4: Run** `cd cloud && npx vitest run && npx tsc --noEmit`, then `cd .. && npx tsc --noEmit && npx vitest run`. Expected: all green.
- [ ] **Step 5: Commit.** `"feat: Mumbai trips and alerts, paused when there is no fresh reading"`

### Task 5: Cleaner routes in the trip's city

**Files:**
- Modify: `cloud/functions/app/routes.ts` (`routeComparison`, `compare`)
- Test: `cloud/test/mumbai.test.ts` (`describe("Mumbai routes")`)

**Interfaces:**
- City = the trip's city when `tripId` is given; otherwise `resolveCity({ zoneIds: [fromZoneId, toZoneId] })`. If a trip is given and its city disagrees with the zones → 400 "Zones from different cities".
- If `readings` (from `readingsByZone`) lacks `fromZoneId` or `toZoneId` → `throw new HttpError(503, "No fresh readings to compare routes")`.
- Unknown zones in between are left to the existing behaviour: the zone graph skips exposure edges without readings, so the cleaner route avoids them, and `scoreRoute` counts their time in `unknownSeconds`.

- [ ] **Step 1: Write failing tests:**
  - `"offers a cleaner Mumbai route that avoids a poor zone"`: pick a pair from `MUMBAI_ZONE_LINKS` with a two-hop alternative. Set the middle zone of the shortest path to 300 and the rest to 80. POST `/v1/routes/compare` with from and to. Expect 200, a `"cleaner"` alternative whose `zoneIds` exclude the 300 zone, and a lower `routeAQIScore` than `"fastest"`.
  - `"answers 503 when a route end has no fresh reading"`: a snapshot without `toZoneId` → 503 with the exact message.
  - `"never scores an unknown zone as clean"`: with a middle zone absent from the snapshot, no alternative's `zoneSummaries` contains it, and any route through it has `unknownSeconds > 0`.
  - `"rejects a route between Delhi and Mumbai zones"` → 400.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `cd cloud && npx vitest run && npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5: Commit.** `"feat: cleaner-route comparison for Mumbai"`

### Task 6: Public read endpoints take `?city=`

**Files:**
- Modify: `cloud/functions/app/public.ts` (`city`, `zones`, `zone`, `current`)
- Test: `cloud/test/mumbai.test.ts` (`describe("Mumbai public reads")`)

**Interfaces:**
- Each handler calls `cityFromParam(req.query.city)` (null → `HttpError(400, "Unknown city; supported: delhi, mumbai")`) and then `loadCity(ctx, id)`.
- `/v1/city` returns `links: c.links` (not the imported `ZONE_LINKS`).
- `zones` and `zone` pass `c.liveOnly` to `airQualityZone`. Mumbai's `sourceLabel` is `c.dataset.sourceLabel`.
- `current` uses `cityReading`, so `reading` can be `null` for Mumbai.

- [ ] **Step 1: Write failing tests:**
  - `"lists Mumbai zones with live values and UNAVAILABLE where there are none"`: a snapshot with only `mum-colaba` at 150 → `/v1/air-quality/zones?city=mumbai` has 51 zones, `mum-colaba` has `{ aqi: 150, source: "LIVE" }`, and one other zone has `{ aqi: null, source: "UNAVAILABLE" }`.
  - `"serves Mumbai's zones and links on /v1/city?city=mumbai"`: 51 zones, and `links` deep-equals `MUMBAI_ZONE_LINKS`.
  - `"answers Mumbai's current reading at a GPS fix"`: `current?city=mumbai&lat=…&lon=…` → `match.zoneId` is a `mum-` id.
  - `"rejects an unknown city"`: `/v1/air-quality/zones?city=pune` → 400.
  - `"keeps Delhi's responses when no city is given"`: the existing `/v1/air-quality/zones` body equals the `?city=delhi` body.
  - `"runs Mumbai without an air store"` (Review Focus 5): `ctx.airFor` undefined → zones all UNAVAILABLE (200), and starting a Mumbai trip gives 201 with `suppression: "stale-data"`.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `cd cloud && npx vitest run && npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5: Commit.** `"feat: Mumbai on the public zone and reading endpoints"`

### Task 7: Whole-branch verification and docs

**Files:**
- Modify: `docs/mumbai.md` (section 3, AWS bullet list: add trips, alerts and routes)
- Modify: `watch/docs/API.md` only if it documents the changed nullable fields. Otherwise leave `watch/` untouched.

- [ ] **Step 1: Run everything.**
  - `cd cloud && npx vitest run && npx tsc --noEmit && npm run synth`
  - `cd .. && npx tsc --noEmit && npx vitest run && npm run lint`

  Expected: all pass, and synth succeeds with no infrastructure diff. Confirm with `git diff main --stat -- cloud/lib` (empty).
- [ ] **Step 2: Smoke-test locally** with `cd cloud && npm run dev`. Then `curl 'localhost:<port>/v1/air-quality/zones?city=mumbai'` returns 51 zones. Use the port the dev server prints.
- [ ] **Step 3: Update `docs/mumbai.md`.** Describe the commute features in Mumbai, the "No fresh reading for this area" rule and the 503 route rule.
- [ ] **Step 4: Commit.** `"docs: Mumbai commute features"`
