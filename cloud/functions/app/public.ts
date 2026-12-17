/**
 * Public, read-only routes (no sign-in; API Gateway throttles them): health,
 * client configuration, city data, zone readings and the watch side of pairing.
 * Nothing here reads or writes user data.
 */
import { CITY_IDS, DEFAULT_CITY, cityFromParam } from "../../../lib/cities/registry";
import type {
  AirQualityZonesResponse,
  ClientConfig,
  CurrentReadingResponse,
  HealthResponse,
  PairingStartResponse,
  PairingStatusResponse,
  Scenario,
} from "../../../types/api";
import { type City, airQualityZone, cityReading, readingsLabel, withLabel } from "../domain/city";
import { resolveLocation } from "../domain/evaluate";
import { PAIRING_TTL_SECONDS, hashSecret, newCode, newSecret, secretMatches } from "../domain/pairing";
import { HttpError, badRequest, notFound } from "../shared/errors";
import { metric } from "../shared/log";
import * as v from "../shared/validation";
import { type AppContext, activeScenario, loadCity, need } from "./context";
import { type ApiRequest, type Route, ok } from "./http";

/** The active scenario, labelled with what actually produced the readings (the live pipeline when fresh). */
function labelled(city: City, scenario: Scenario) {
  return { ...withLabel(scenario), label: readingsLabel(city, scenario) };
}

/** `?city=` → the loaded city: absent means Delhi (existing clients), unknown is a 400. */
async function cityFor(req: ApiRequest, ctx: AppContext): Promise<City> {
  const id = cityFromParam(req.query.city);
  if (!id) throw new HttpError(400, `Unknown city; supported: ${CITY_IDS.join(", ")}`);
  return loadCity(ctx, id);
}

async function health(_req: ApiRequest, ctx: AppContext) {
  const now = ctx.clock();
  const city = await loadCity(ctx);
  const body: HealthResponse = {
    status: "ok",
    version: ctx.config.version,
    stage: ctx.config.stage,
    provenance: city.live ? "verified" : city.dataset.provenance,
    scenario: labelled(city, await activeScenario(ctx, now)),
    push: Boolean(ctx.config.push.sandboxArn || ctx.config.push.productionArn || ctx.config.push.fcmArn),
    realtime: Boolean(ctx.config.realtime),
    routing: ctx.config.routing,
  };
  return ok(body);
}

/** Everything a client needs to sign in and subscribe. Identifiers only — no secrets. */
async function clientConfig(_req: ApiRequest, ctx: AppContext) {
  const c = ctx.config;
  const body: ClientConfig = {
    apiVersion: "v1",
    stage: c.stage,
    region: c.region,
    cognito: c.cognito ?? { userPoolId: "", webClientId: "", iosClientId: "", watchClientId: "", androidClientId: "" },
    realtime: c.realtime,
    routing: c.routing,
    push: Boolean(c.push.sandboxArn || c.push.productionArn || c.push.fcmArn),
    webUrl: c.webUrl,
  };
  return ok(body);
}

async function city(req: ApiRequest, ctx: AppContext) {
  const now = ctx.clock();
  const c = await cityFor(req, ctx);
  return ok({
    dataset: { ...c.dataset, links: c.links },
    scenario: labelled(c, await activeScenario(ctx, now)),
    generatedAt: now.toISOString(),
  });
}

async function zones(req: ApiRequest, ctx: AppContext) {
  const now = ctx.clock();
  const c = await cityFor(req, ctx);
  const scenario = await activeScenario(ctx, now);
  const body: AirQualityZonesResponse = {
    zones: c.dataset.zones.map((z) => airQualityZone(z, scenario, c.dataset.provenance, now.toISOString(), c.live, c.liveOnly)),
    scenario: labelled(c, scenario),
    sourceLabel: c.live && !c.liveOnly ? "CPCB / DPCC monitoring stations (live), CAMS model where no station is near" : c.dataset.sourceLabel,
    generatedAt: now.toISOString(),
  };
  return ok(body);
}

async function zone(req: ApiRequest, ctx: AppContext) {
  const now = ctx.clock();
  const c = await cityFor(req, ctx);
  const z = c.byId.get(v.id(req.params.zoneId, "zoneId")) ?? notFound("Unknown zone");
  const scenario = await activeScenario(ctx, now);
  return ok({ zone: airQualityZone(z, scenario, c.dataset.provenance, now.toISOString(), c.live, c.liveOnly), scenario: labelled(c, scenario) });
}

/** Reading at a GPS fix (`lat`,`lon`) or zone (`zoneId`). Spec "nearby" maps here. */
async function current(req: ApiRequest, ctx: AppContext) {
  const now = ctx.clock();
  const c = await cityFor(req, ctx);
  const lat = Number(req.query.lat);
  const lon = Number(req.query.lon);
  const hasGeo = req.query.lat !== undefined && Number.isFinite(lat) && Number.isFinite(lon);
  const zoneId = v.isId(req.query.zoneId) ? req.query.zoneId : null;
  if (!hasGeo && !zoneId) badRequest("Pass lat and lon, or zoneId");
  const match = resolveLocation(c, { geo: hasGeo ? { lat, lon } : null, zoneId, simulated: !hasGeo });
  const scenario = await activeScenario(ctx, now);
  const body: CurrentReadingResponse = {
    reading: cityReading(c, c.byId.get(match.zoneId)!, scenario),
    match,
    scenario: labelled(c, scenario),
    generatedAt: now.toISOString(),
  };
  return ok(body);
}

/**
 * The snapshot store for `?city=` (default Delhi, so existing clients are
 * unchanged). An unknown city is a 400, never another city's data.
 */
function airRepoFor(req: ApiRequest, ctx: AppContext) {
  const city = cityFromParam(req.query.city);
  if (!city) throw new HttpError(400, `Unknown city; supported: ${CITY_IDS.join(", ")}`);
  if (city === DEFAULT_CITY && ctx.air) return { city, repo: ctx.air };
  return { city, repo: need(ctx.airFor, "air")(city) };
}

/** Latest snapshot from the ingestion pipeline: what the dashboard renders in Live mode. */
async function airLive(req: ApiRequest, ctx: AppContext) {
  const { city, repo } = airRepoFor(req, ctx);
  const snapshot = await repo.latest();
  if (!snapshot) throw new HttpError(503, `No live snapshot for ${city} yet: the ingestion schedule has not run`);
  if (snapshot.city !== city) throw new HttpError(500, "Stored snapshot belongs to another city");
  return ok(snapshot);
}

/** Compact recorded history (default 24 h, max 7 days) for the dashboard timeline. */
async function airHistory(req: ApiRequest, ctx: AppContext) {
  const { city, repo } = airRepoFor(req, ctx);
  const hours = Math.min(168, Math.max(1, Number(req.query.hours) || 24));
  const since = new Date(ctx.clock().getTime() - hours * 3600_000).toISOString();
  return ok({ city, points: await repo.history(since), hours });
}

async function scenario(_req: ApiRequest, ctx: AppContext) {
  return ok(withLabel(await activeScenario(ctx, ctx.clock())));
}

// ---------------------------------------------------------------- Pairing (watch side)

async function startPairing(_req: ApiRequest, ctx: AppContext) {
  const pairing = need(ctx.pairing, "pairing");
  const now = ctx.clock();
  const secret = newSecret();
  for (let attempt = 0; attempt < 5; attempt++) {
    const record = {
      pairingId: ctx.newId(),
      code: newCode(),
      secretHash: hashSecret(secret),
      status: "pending" as const,
      expiresAt: Math.floor(now.getTime() / 1000) + PAIRING_TTL_SECONDS,
      createdAt: now.toISOString(),
    };
    if (await pairing.create(record)) {
      metric("PairingsStarted");
      const body: PairingStartResponse = { pairingId: record.pairingId, code: record.code, secret, expiresAt: new Date(record.expiresAt * 1000).toISOString() };
      return ok(body, 201);
    }
  }
  throw new Error("Could not allocate a pairing code");
}

async function pairingStatus(req: ApiRequest, ctx: AppContext) {
  const pairingId = v.id(req.params.pairingId, "pairingId");
  const secret = req.headers["x-pairing-secret"];
  const record = await need(ctx.pairing, "pairing").get(pairingId);
  // The same answer for "unknown" and "wrong secret": nothing to probe.
  if (!record || typeof secret !== "string" || !secretMatches(secret, record.secretHash)) notFound("Unknown pairing");
  const expired = record!.expiresAt <= Math.floor(ctx.clock().getTime() / 1000);
  const body: PairingStatusResponse & { devToken?: string } = {
    status: expired && record!.status !== "consumed" ? "expired" : record!.status,
    ...(record!.status === "approved" && !expired ? { username: record!.username, email: record!.email } : {}),
  };
  // Local dev server only: there is no Cognito to sign in to, so hand out a dev token.
  if (ctx.config.devMode && body.status === "approved" && record!.userId) body.devToken = `dev.${record!.userId}`;
  return ok(body);
}

export const publicRoutes: Route[] = [
  { method: "GET", path: "/v1/health", auth: false, handler: health },
  { method: "GET", path: "/v1/client-config", auth: false, handler: clientConfig },
  { method: "GET", path: "/v1/city", auth: false, handler: city },
  { method: "GET", path: "/v1/air-quality/zones", auth: false, handler: zones },
  { method: "GET", path: "/v1/air-quality/zones/{zoneId}", auth: false, handler: zone },
  { method: "GET", path: "/v1/air-quality/current", auth: false, handler: current },
  { method: "GET", path: "/v1/scenario", auth: false, handler: scenario },
  { method: "GET", path: "/v1/air/live", auth: false, handler: airLive },
  { method: "GET", path: "/v1/air/history", auth: false, handler: airHistory },
  { method: "POST", path: "/v1/pairing", auth: false, handler: startPairing },
  { method: "GET", path: "/v1/pairing/{pairingId}", auth: false, handler: pairingStatus },
];
