/**
 * Step 1 of the Mumbai geography pipeline: downloads the raw source data once
 * into .cache/geo/mumbai/ (git-ignored). Re-running skips anything already
 * downloaded, so the public servers are hit only for missing pieces.
 *
 *   node scripts/mumbai/fetch-sources.ts
 *
 * Sources
 * - OpenStreetMap via the Overpass API (© OpenStreetMap contributors, ODbL):
 *   coastline, water, green and land-use areas, roads, railways, stations,
 *   building footprints (tiled so each query stays small) and named landmarks.
 * - AWS Terrain Tiles (terrarium PNG; SRTM-based composite, public) for terrain.
 *
 * The browser never calls these services: step 2 (build-assets.ts) turns the
 * cache into compact files under public/geo/mumbai/.
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { MUMBAI_GEO_BOUNDS as B, MUMBAI_BUILDING_BOUNDS as BB } from "../../lib/cities/mumbai-bounds.ts";

const CACHE = join(process.cwd(), ".cache/geo/mumbai");
mkdirSync(CACHE, { recursive: true });

const ENDPOINTS = [
  "https://overpass.kumi.systems/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
  "https://overpass-api.de/api/interpreter",
];
export const ELEVATION_ZOOM = 12;
const UA = "aeroscope-geo-preprocess/1.0 (offline, one-time extract)";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function tryEndpoint(endpoint: string, query: string): Promise<unknown> {
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "user-agent": UA, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ data: query }),
    signal: AbortSignal.timeout(240_000),
  });
  const text = await res.text();
  if (res.ok && text.trimStart().startsWith("{")) {
    const body = JSON.parse(text) as { remark?: string };
    if (body.remark && /runtime error|timed out|out of memory/i.test(body.remark)) throw new Error(body.remark);
    return body;
  }
  const detail = text.match(/Error<\/strong>:([^<]*)/)?.[1] ?? text.slice(0, 120);
  throw new Error(`HTTP ${res.status}: ${detail.replace(/\s+/g, " ").trim()}`);
}

/**
 * Public Overpass instances are busy and some sit behind load balancers with a
 * broken backend, so each round tries every endpoint (a few quick retries each)
 * before backing off.
 */
async function overpass(query: string, label: string): Promise<unknown> {
  let wait = 5000;
  for (let round = 0; round < 6; round++) {
    for (const endpoint of ENDPOINTS) {
      for (let quick = 0; quick < 4; quick++) {
        try {
          return await tryEndpoint(endpoint, query);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          const host = new URL(endpoint).host;
          console.warn(`  ${label}: ${host} failed (${msg.slice(0, 110)})`);
          // A broken load-balanced backend answers instantly: retry the same host at once.
          if (!/osm3s_osm_base|No such file/.test(msg)) break;
          await sleep(800);
        }
      }
    }
    await sleep(wait);
    wait = Math.min(wait * 2, 60_000);
  }
  throw new Error(`${label}: all attempts failed`);
}

const bbox = (b: { minLat: number; minLon: number; maxLat: number; maxLon: number }) => `${b.minLat},${b.minLon},${b.maxLat},${b.maxLon}`;
const FULL = bbox(B);

const LAYERS: Record<string, string> = {
  coastline: `way["natural"="coastline"](${FULL});`,
  water: `(
    way["natural"="water"](${FULL}); relation["natural"="water"](${FULL});
    way["waterway"="riverbank"](${FULL}); way["landuse"="reservoir"](${FULL}); relation["landuse"="reservoir"](${FULL});
    way["landuse"="basin"](${FULL});
  );`,
  rivers: `way["waterway"~"^(river|canal|stream)$"](${FULL});`,
  green: `(
    way["leisure"~"^(park|garden|golf_course|pitch|stadium|playground|nature_reserve)$"](${FULL});
    relation["leisure"~"^(park|garden|golf_course|nature_reserve)$"](${FULL});
    way["landuse"~"^(forest|grass|recreation_ground|meadow|cemetery|village_green|farmland|orchard)$"](${FULL});
    relation["landuse"~"^(forest|grass|recreation_ground|meadow)$"](${FULL});
    way["natural"~"^(wood|wetland|scrub|grassland|beach|sand|heath)$"](${FULL});
    relation["natural"~"^(wood|wetland|scrub|beach)$"](${FULL});
    relation["boundary"="protected_area"](${FULL}); relation["boundary"="national_park"](${FULL});
  );`,
  landuse: `(
    way["landuse"~"^(industrial|commercial|retail|railway|port|construction|brownfield|military|landfill)$"](${FULL});
    relation["landuse"~"^(industrial|commercial|retail|port|military|landfill)$"](${FULL});
    way["aeroway"~"^(aerodrome|runway|taxiway|apron|terminal)$"](${FULL});
    relation["aeroway"="aerodrome"](${FULL});
  );`,
  roads: `way["highway"~"^(motorway|trunk|primary|secondary|tertiary|motorway_link|trunk_link|primary_link|secondary_link)$"](${FULL});`,
  minorRoads: `way["highway"~"^(residential|unclassified|tertiary_link|living_street)$"](${bbox(BB)});`,
  rail: `(
    way["railway"~"^(rail|subway|light_rail|monorail|narrow_gauge)$"](${FULL});
  );`,
  stations: `(
    node["railway"~"^(station|halt)$"](${FULL});
    node["public_transport"="station"](${FULL});
  );`,
  places: `node["place"~"^(suburb|neighbourhood|quarter)$"](${FULL});`,
  landmarks: `(
    nwr["name"~"Gateway of India|Taj Mahal Palace|Chhatrapati Shivaji Maharaj Terminus|Churchgate|Crawford Market|Haji Ali|Mahalaxmi Race|Bandra Fort|Bandra-Worli Sea Link|Rajiv Gandhi Sea Link|Shivaji Park|Mount Mary|Siddhivinayak|Wankhede|Rajabai|Bombay Stock Exchange|Flora Fountain|Hutatma Chowk|Asiatic Society|Atal Setu|Mumbai Trans Harbour|Antilia|Global Vipassana|Juhu Beach|Powai Lake|Vihar Lake|Tulsi Lake|Indian Institute of Technology Bombay|Kanheri|Nehru Science|Dharavi|Bhabha Atomic|Elephanta|Marine Drive|Girgaon Chowpatty|Hiranandani|Palladium|World One|Nariman Point|Air India Building|Mumbai Port|Ballard Estate|Sassoon Dock|Colaba Causeway|Prince of Wales|Chhatrapati Shivaji Maharaj Vastu|Mumbai University|Jio World|Phoenix|Mahim Fort|Worli Fort|Afghan Church|Bombay High Court|Mantralaya|Oval Maidan|Azad Maidan|Brabourne"](${FULL});
  );`,
};

function buildingTiles(step = 0.04) {
  const tiles: { id: string; b: { minLat: number; minLon: number; maxLat: number; maxLon: number } }[] = [];
  for (let lat = BB.minLat; lat < BB.maxLat - 1e-9; lat += step) {
    for (let lon = BB.minLon; lon < BB.maxLon - 1e-9; lon += step) {
      const b = { minLat: +lat.toFixed(4), minLon: +lon.toFixed(4), maxLat: +Math.min(BB.maxLat, lat + step).toFixed(4), maxLon: +Math.min(BB.maxLon, lon + step).toFixed(4) };
      tiles.push({ id: `${b.minLat.toFixed(2)}_${b.minLon.toFixed(2)}`, b });
    }
  }
  return tiles;
}

async function fetchLayer(name: string, body: string, outBody = "out body geom qt;") {
  const file = join(CACHE, `${name}.json`);
  if (existsSync(file)) return;
  const t = Date.now();
  const data = await overpass(`[out:json][timeout:180];${body}${outBody}`, name);
  writeFileSync(file, JSON.stringify(data));
  const n = (data as { elements?: unknown[] }).elements?.length ?? 0;
  console.log(`✓ ${name}: ${n} elements (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  await sleep(1500);
}

/** Web-Mercator tile index of a coordinate. */
export function tileOf(lat: number, lon: number, z: number) {
  const n = 2 ** z;
  const r = (lat * Math.PI) / 180;
  return { x: Math.floor(((lon + 180) / 360) * n), y: Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n) };
}

/**
 * Terrain: AWS Terrain Tiles (Mapzen "terrarium" PNG encoding, public, no key;
 * SRTM / GMTED / ETOPO1 composite). Decoded in build-assets.ts.
 */
async function fetchElevation(z = ELEVATION_ZOOM) {
  const dir = join(CACHE, "terrain");
  mkdirSync(dir, { recursive: true });
  const a = tileOf(B.maxLat, B.minLon, z);
  const b = tileOf(B.minLat, B.maxLon, z);
  for (let x = a.x; x <= b.x; x++) {
    for (let y = a.y; y <= b.y; y++) {
      const file = join(dir, `${z}_${x}_${y}.png`);
      if (existsSync(file)) continue;
      const res = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`, { headers: { "user-agent": UA } });
      if (!res.ok) throw new Error(`terrain tile ${z}/${x}/${y}: HTTP ${res.status}`);
      writeFileSync(file, Buffer.from(await res.arrayBuffer()));
      await sleep(150);
    }
  }
  console.log(`✓ terrain: tiles x ${a.x}–${b.x}, y ${a.y}–${b.y} at z${z}`);
}

async function main() {
  const only = process.argv[2];
  if (!only || only === "elevation") await fetchElevation();
  for (const [name, body] of Object.entries(LAYERS)) {
    if (only && only !== name && only !== "osm") continue;
    await fetchLayer(name, body, name === "stations" || name === "places" ? "out body qt;" : "out body geom qt;");
  }
  if (!only || only === "buildings" || only === "osm") {
    mkdirSync(join(CACHE, "buildings"), { recursive: true });
    const tiles = buildingTiles();
    let i = 0;
    for (const tile of tiles) {
      i++;
      const file = join(CACHE, "buildings", `${tile.id}.json`);
      if (existsSync(file)) continue;
      const t = Date.now();
      const q = `[out:json][timeout:180];(way["building"](${bbox(tile.b)});relation["building"]["type"="multipolygon"](${bbox(tile.b)}););out body geom qt;`;
      const data = (await overpass(q, `buildings ${tile.id}`)) as { elements?: unknown[] };
      writeFileSync(file, JSON.stringify(data));
      console.log(`✓ buildings ${tile.id} (${i}/${tiles.length}): ${data.elements?.length ?? 0} (${((Date.now() - t) / 1000).toFixed(1)} s)`);
      await sleep(1500);
    }
  }
  console.log("done");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
