# Mumbai: city model, live data and multi-city architecture

Open **`/map/mumbai`**. The city menu next to the logo switches between Delhi
(`/map`) and Mumbai. Delhi's scene, data and API behaviour are unchanged.

## 1. What is on screen

- **A 3D Mumbai built from real geography.** Coastline, creeks and lakes, terrain,
  13.8k major roads and 40.9k minor streets, 944 rail ways and 117.7k building
  footprints, all from OpenStreetMap. Terrain comes from AWS Terrain Tiles. Tagged
  heights are used where OSM has them (14.4k buildings). The other 103.3k heights are
  estimated from building type and footprint, and the building panel marks them
  **ESTIMATED HEIGHT**.
- **51 air-quality zones** across 8 regions (`data/mumbai-zones.ts`). Each zone is the
  land nearest its neighbourhood centre (a land-only Voronoi), so no zone spans open
  sea.
- **Landmarks:** 26 procedural landmarks, including the Gateway of India, Taj Mahal
  Palace, CSMT, Haji Ali, the Bandra–Worli Sea Link pylons, Bandra Fort, Wankhede,
  Mahalaxmi Racecourse, the airport tower and the Trombay refinery tanks. 19 are
  positioned from their OpenStreetMap object. Seven use a reference coordinate, and
  their panel says so: Dadar station, CSMIA Terminal 2, BKC, Powai Lake, IIT Bombay,
  Tulsi Lake and the Trombay industrial area.
- **Life (simulated, and labelled so):**
  - Western, Central and Harbour suburban trains on the real track geometry, two
    metro routes traced from the OSM metro track, and the Monorail.
  - Road traffic on the real network, with density following Mumbai time.
  - Ferries to Elephanta and Mandwa, port and fishing traffic, anchored ships.
  - Aircraft on the longest runway.

  None of it is live tracking.
- **Lighting:** day, sunset over the Arabian Sea, and night with the Queen's Necklace
  along Marine Drive. "Mumbai time" follows the clock in IST.
- **Layers:**
  - Air quality: heatmap, zone boundaries, labels, stations, satellite fires and wind.
  - City: traffic, rail, maritime, green cover, buildings and weather (clouds, rain).
- **Dashboard:**
  - KPIs: zone average AQI, high-pollution zones (AQI > 200) and average PM2.5.
  - A detail panel for zones, buildings, landmarks and stations.
  - Bottom tabs: Overview, Zones, Stations, Sources and Method.
  - Search, a minimap, and the AQI / PM2.5 / PM10 / NO₂ switch.
- **Modes:**
  - **Live:** the latest snapshot.
  - **History:** recorded snapshots on a timeline.
  - **Demo:** a synthetic field for trying the interface. Every value is labelled
    DEMO and a banner says so.

## 2. Live data and how each number is labelled

Mumbai uses the same server-side pipeline as Delhi (`lib/live-data/`), configured by
`MUMBAI` in `lib/live-data/city.ts`.

| Source | What it gives | Key |
| --- | --- | --- |
| CPCB real-time AQI via data.gov.in | Station PM2.5 / PM10 (state "Maharashtra", city "Mumbai") | `DATA_GOV_IN_API_KEY` |
| OpenAQ v3 | Station PM2.5 / PM10 inside the city box | `OPENAQ_API_KEY` |
| CAMS via Open-Meteo | Modelled PM2.5, PM10, NO₂, SO₂, O₃ and CO; 24 h forecast; weather | none |
| NASA FIRMS (VIIRS) | Fire detections, shown as a separate layer | `FIRMS_MAP_KEY` |

Stations are discovered at run time inside the bounding box (18.88–19.29 N,
72.76–73.05 E), and duplicates across the two feeds are removed. No station
positions are hard-coded. On 16 Dec 2026 the snapshot held 25 stations (22 CPCB and 3
OpenAQ), and all 51 zones had station-based values.

**Zone values and labels** (`lib/cities/mumbai-air.ts`):

| Label | Meaning |
| --- | --- |
| OBSERVED | A reference station within 2 km reported in the last 3 h |
| ESTIMATED | Inverse-distance blend of stations 2–6 km away |
| MODELLED | No fresh station nearby; CAMS global model (~0.4°, about 45 km grid) at the nearest of 8 model points. Not neighbourhood detail |
| CACHED | The snapshot is more than 90 minutes old |
| UNAVAILABLE | Nothing usable. Drawn hatched grey, never coloured as clean air |
| DEMO | Synthetic (Demo mode only) |

- **AQI:** Indian National AQI sub-indices from the latest hourly concentrations. The
  official AQI uses 24 h averages, so every value is shown as **indicative**.
- **NO₂:** comes only from the model and is labelled "NO₂ (model)".
- **Source attribution:** not estimated (traffic, construction, industry and sea salt
  are not split out). There is no validated source-apportionment model, and the zone
  panel says so.
- **Fires:** shown on their own layer and never folded into a zone value.

## 3. Multi-city architecture

- **Registry:** `lib/cities/registry.ts` holds `CITY_IDS`, the default city (Delhi),
  names and URLs. `cityFromParam` validates `?city=`.
- **City config:** `lib/live-data/city.ts` holds per-city bounding box, CPCB
  state/city, fire region, zones, model points and station radius.
- **Local pipeline:** `lib/live-data/local-pipeline.ts` keeps cache, in-flight
  requests and 24 h history separately for each city.
- **API:** `GET /api/air-quality/live?city=mumbai` and
  `/api/air-quality/history?city=mumbai`.
  - No `city` means Delhi, exactly as before.
  - An unknown city returns 400.
  - A snapshot for another city is never returned.
- **Client:** Mumbai has its own store (`store/mumbai-store.ts`), and `setLive`
  rejects any snapshot whose `city` is not `mumbai`.
- **AWS (Lambda code only; no infrastructure change):**
  - The ingest Lambda builds one snapshot per city, concurrently. `INGEST_CITIES`
    can limit it (default: all cities). It fails only if every city fails.
  - DynamoDB records are keyed by `city`. Delhi keeps its keys.
  - S3 archive: Delhi keeps `snapshots/YYYY/…`; other cities use
    `snapshots/{city}/YYYY/…`.
  - Metrics: Delhi keeps its dimensionless metrics, so existing alarms and the
    dashboard are untouched. Other cities add a `City` dimension.
  - The public API takes `?city=` and validates it the same way. That covers
    `/v1/air/live`, `/v1/air/history`, `/v1/city`, `/v1/air-quality/zones`,
    `/v1/air-quality/zones/{id}` and `/v1/air-quality/current`.
  - Tests: `cloud/test/live.test.ts`, "city-scoped live data".
- **Trips, alerts and cleaner routes in Mumbai** (see section 3a).

## 3a. Commute features in Mumbai

Trips, "poor air ahead" alerts and cleaner-route comparison work in Mumbai as
they do in Delhi, from live data only.

- **Which city a trip is in.** The city is set when the trip starts, from (in
  order) an explicit `city`, the zone ids sent, then the GPS fix. A trip started
  with none of these takes its city from its first position. After that the city
  never changes: a Delhi fix on a Mumbai trip is "Outside Mumbai coverage".
  Zones from two cities in one request are a 400. Trip status carries `city`.
- **No fresh reading.** Mumbai has no scenario model. When its snapshot is more
  than 2 hours old, or a zone has no value:
  - the trip keeps running and positions are still matched to zones;
  - the evaluation has `reading: null` and suppression `stale-data`, and no
    alert or look-ahead alert is raised (apps show "No fresh reading for this
    area");
  - that time does not count toward exposure;
  - zone lists show the zone as `UNAVAILABLE` with `aqi: null`, never as clean.
- **Routes.** Mumbai's zone neighbours are generated from the land-only Voronoi
  zone map (`scripts/mumbai/build-commute.ts` writes `data/mumbai-commute.ts`):
  51 zones, 113 links, all connected over land. Route comparison answers 503
  "No fresh readings to compare routes" when either end has no reading. The
  cleaner route avoids zones without a reading, and time spent in them is
  reported as `unknownSeconds`, never scored as clean.
- **Local development.** `cd cloud && npm run dev` now ingests live data for
  every city.
- Tests: `cloud/test/mumbai.test.ts` and `lib/cities/mumbai-commute.test.ts`.
- **Adding a city:**
  1. Add it to the registry.
  2. Add a `CityConfig`.
  3. Add zone anchors.
  4. Run a geography build for it.

The ingest Lambda picks it up without infrastructure changes.

## 4. Geography pipeline (offline)

The browser never calls OpenStreetMap or the terrain service. Two scripts run
offline, and the result is static files in `public/geo/mumbai/`.

```bash
node --no-warnings scripts/mumbai/fetch-sources.ts            # downloads to .cache/geo/mumbai (Overpass + terrain tiles)
node --no-warnings scripts/mumbai/build-assets.ts             # about 70 s; writes public/geo/mumbai/
```

- **`fetch-sources.ts`:** takes `osm`, `elevation`, a layer name or `buildings`.
  - It tries three Overpass mirrors with retries.
  - Downloaded files are cached in `.cache/` (git-ignored), and finished building
    tiles are skipped on re-runs.
  - Building tiles are 0.04° squares and take a while, because the public Overpass
    servers are often busy.
- **`build-assets.ts`:** produces the following.
  - Land/sea classification and a signed shore distance field.
  - Terrain, lakes, and a land-cover texture.
  - Ribbon meshes for roads and rail, with viaduct piers and street lights.
  - Train, metro and monorail routes and traffic lanes.
  - Building tiles (400 m) plus a merged overview LOD, and trees.
  - The zone raster and outlines, landmark verification and water-only ship routes.

**Size:**
- **First visit:** about 21 MB, or 9.1 MB gzipped. Most of it is the road and rail
  meshes, the overview buildings and the ground texture.
- **Building tiles:** 49 MB in all, 89 tiles of up to 2.5 MB each, streamed only near
  the camera.

**Attribution** (shown in the legend): © OpenStreetMap contributors (ODbL); AWS
Terrain Tiles; CAMS via Open-Meteo; CPCB; OpenAQ; NASA FIRMS.

## 5. Performance

Measured in the in-app browser on this development Mac (1440×900, device pixel
ratio 1):
- **City overview:** about 71 fps; 95th-percentile frame 25.6 ms; JS heap about
  105 MB.

**Not yet measured on the target MacBook Air M1 (8 GB).** Measure it there before
relying on it.

**Built-in safeguards:**
- Building tiles stream in only when the camera is closer than about 10 km. The
  nearest tiles load first; at most 24 are shown and 40 cached.
- Far tiles fall back to the merged overview LOD.
- `PerformanceMonitor` lowers resolution when the frame rate drops.
- Rendering pauses in a hidden tab.
- Phones get fewer vehicles and the 2k ground texture.

## 6. Known gaps

- **Not deployed:** the city-aware Lambda and API, including Mumbai trips, alerts
  and routes, are written and tested, but deploying is a separate decision. CloudWatch alarms watch only Delhi's dimensionless metrics.
  Add `City=mumbai` alarms if Mumbai needs paging.
- **No what-if scenarios:** Mumbai has Live, History and Demo, but not Delhi-style
  what-if scenarios.
- **History is coarse:** recorded points don't store station distances, so history
  values are labelled ESTIMATED.
- **OSM data gaps:**
  - 88% of building heights are estimated.
  - Multipolygon building relations are not yet included.
  - The second metro route (20.5 km) has only one matched stop, because its OSM stop
    names don't match the traced line. The two metro routes are the longest paths
    through the metro track, not individual named lines.
- **Zone anchors:** three are more than 1.5 km from the OSM place node of the same
  name. Deonar is anchored at the landfill on purpose; Colaba and Wadala are
  neighbourhood centres. The build log lists them.
