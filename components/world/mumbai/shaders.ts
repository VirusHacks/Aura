/**
 * Materials for the Mumbai world. Built-in Lambert materials (so shadows, fog
 * and tone mapping stay consistent) extended with small shader patches:
 * ground = land-cover texture + coastline cut + zone heatmap; buildings =
 * clay palette + windows that light up at night; roads and rail = markings
 * drawn from ribbon coordinates; sea = depth from the shore distance field.
 */
import * as THREE from "three";
import { metricIndex, type AirMetric, type ZoneAir } from "@/lib/cities/mumbai-air";
import type { MumbaiAssets } from "./assets";

export const MAX_ZONES = 64;

/** Per-zone values for the heatmap: r = value / 500, g = has value, b = selected/hover, a = provenance code. */
const zoneBytes = new Uint8Array(MAX_ZONES * 4);
export const zoneDataTexture = new THREE.DataTexture(zoneBytes, MAX_ZONES, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
zoneDataTexture.minFilter = zoneDataTexture.magFilter = THREE.NearestFilter;
zoneDataTexture.needsUpdate = true;

const PROVENANCE_CODE: Record<ZoneAir["provenance"], number> = { OBSERVED: 1, ESTIMATED: 2, MODELLED: 3, CACHED: 4, UNAVAILABLE: 5, DEMO: 6 };

export function writeZoneData(order: readonly string[], zones: Record<string, ZoneAir>, metric: AirMetric, selected: string | null, hover: string | null) {
  zoneBytes.fill(0);
  order.forEach((id, i) => {
    const k = i + 1; // 0 = no zone
    const z = zones[id];
    const v = z ? metricIndex(z, metric) : null;
    zoneBytes[k * 4] = v === null ? 0 : Math.round((Math.min(500, v) / 500) * 255);
    zoneBytes[k * 4 + 1] = v === null ? 0 : 255;
    zoneBytes[k * 4 + 2] = id === selected ? 255 : id === hover ? 128 : 0;
    zoneBytes[k * 4 + 3] = z ? PROVENANCE_CODE[z.provenance] : 5;
  });
  zoneDataTexture.needsUpdate = true;
}

/** Uniforms shared by every Mumbai material, updated once per frame by the scene. */
export const shared = {
  uTime: { value: 0 },
  /** 0 = day, 1 = full night. */
  uNight: { value: 0 },
  /** 0..1 warmth of low sun. */
  uDusk: { value: 0 },
  uHeat: { value: 0.62 },
  uBounds: { value: 1 },
  uZoneData: { value: zoneDataTexture as THREE.Texture },
  uZoneIds: { value: null as THREE.Texture | null },
  /** x0, z0, cell, unused. */
  uZoneGrid: { value: new THREE.Vector4() },
  /** x0, z0, width, depth of the ground rasters. */
  uGround: { value: new THREE.Vector4() },
  uShore: { value: null as THREE.Texture | null },
  uShoreScale: { value: 60 },
  uSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.3) },
  uSunColor: { value: new THREE.Color("#fff3df") },
};

export function bindAssets(a: MumbaiAssets) {
  shared.uZoneIds.value = a.zoneIds;
  shared.uZoneGrid.value.set(a.zones.x0, a.zones.z0, a.zones.cell, 0);
  shared.uGround.value.set(a.meta.world.minX, a.meta.world.minZ, a.meta.ground.width * a.meta.ground.cell, a.meta.ground.height * a.meta.ground.cell);
  shared.uShore.value = a.shore;
  shared.uShoreScale.value = a.meta.ground.shoreScale;
}

const RAMP = /* glsl */ `
vec3 mbSrgb(vec3 c) { return pow(c, vec3(2.2)); }
vec3 mbAqiRamp(float a) {
  vec3 c0 = vec3(0.184, 0.620, 0.267);
  vec3 c1 = vec3(0.580, 0.788, 0.278);
  vec3 c2 = vec3(0.961, 0.773, 0.094);
  vec3 c3 = vec3(0.941, 0.549, 0.0);
  vec3 c4 = vec3(0.878, 0.192, 0.192);
  vec3 c5 = vec3(0.490, 0.114, 0.184);
  vec3 c = a < 75.0 ? mix(c0, c1, a / 75.0)
    : a < 150.0 ? mix(c1, c2, (a - 75.0) / 75.0)
    : a < 250.0 ? mix(c2, c3, (a - 150.0) / 100.0)
    : a < 350.0 ? mix(c3, c4, (a - 250.0) / 100.0)
    : mix(c4, c5, clamp((a - 350.0) / 100.0, 0.0, 1.0));
  return mbSrgb(c);
}
float mbHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
`;

const ZONE_FN = /* glsl */ `
uniform sampler2D uZoneData;
uniform sampler2D uZoneIds;
uniform vec4 uZoneGrid;
uniform float uHeat;
uniform float uBounds;
int mbZoneAt(vec2 p) {
  ivec2 size = textureSize(uZoneIds, 0);
  ivec2 c = ivec2(floor((p - uZoneGrid.xy) / uZoneGrid.z));
  if (c.x < 0 || c.y < 0 || c.x >= size.x || c.y >= size.y) return 0;
  return int(texelFetch(uZoneIds, c, 0).r * 255.0 + 0.5);
}
// rgb = colour (linear), a = overlay strength
vec4 mbZoneOverlay(vec2 p) {
  vec2 g = (p - uZoneGrid.xy) / uZoneGrid.z - 0.5;
  vec2 b = floor(g);
  vec2 f = g - b;
  vec3 col = vec3(0.0);
  float wsum = 0.0;
  float cover = 0.0;
  float unavailable = 0.0;
  for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
    vec2 o = vec2(float(i), float(j));
    float w = (i == 0 ? 1.0 - f.x : f.x) * (j == 0 ? 1.0 - f.y : f.y);
    int id = mbZoneAt((b + o + 0.5) * uZoneGrid.z + uZoneGrid.xy);
    if (id == 0) continue;
    vec4 d = texelFetch(uZoneData, ivec2(id, 0), 0);
    cover += w;
    if (d.g < 0.5) { unavailable += w; continue; }
    col += mbAqiRamp(d.r * 500.0) * w;
    wsum += w;
  }
  vec4 outc = vec4(0.0);
  if (wsum > 0.0) outc = vec4(col / wsum, uHeat * cover * (wsum / max(cover, 1e-4)));
  // Missing data is hatched grey, never coloured as clean air.
  if (unavailable > 0.0) {
    float stripe = step(0.5, fract((p.x + p.y) / 7.0));
    vec3 hatch = mix(vec3(0.55), vec3(0.42), stripe);
    float a = uHeat * 0.55 * unavailable;
    outc.rgb = mix(outc.rgb, hatch, a / max(outc.a + a, 1e-4));
    outc.a = max(outc.a, a);
  }
  // Boundaries: compare zone ids a pixel or two apart (constant on-screen width).
  int here = mbZoneAt(p);
  float px = max(fwidth(p.x), fwidth(p.y)) * 1.6;
  int e1 = mbZoneAt(p + vec2(px, 0.0));
  int e2 = mbZoneAt(p + vec2(0.0, px));
  int e3 = mbZoneAt(p - vec2(px, 0.0));
  int e4 = mbZoneAt(p - vec2(0.0, px));
  bool edge = here != e1 || here != e2 || here != e3 || here != e4;
  float sel = here > 0 ? texelFetch(uZoneData, ivec2(here, 0), 0).b : 0.0;
  if (sel > 0.0 && here > 0) {
    // Selected / hovered zone: lift and edge glow.
    outc.rgb = mix(outc.rgb, vec3(1.0), 0.08 * sel);
  }
  if (edge && here > 0) {
    float strength = sel > 0.75 ? 1.0 : sel > 0.25 ? 0.75 : 0.45 * uBounds;
    vec3 ec = sel > 0.25 ? vec3(1.0, 0.98, 0.94) : vec3(0.18, 0.2, 0.22);
    outc.rgb = mix(outc.rgb, ec, strength / max(outc.a + strength, 1e-4) * (outc.a > 0.0 ? 1.0 : 1.0));
    outc.a = max(outc.a, strength);
  }
  return outc;
}
`;

/** Patches a built-in material's vertex shader to expose the world position. */
function withWorldPos(shader: THREE.WebGLProgramParametersWithUniforms) {
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nvarying vec3 vMbWorld;")
    .replace("#include <project_vertex>", "#include <project_vertex>\nvMbWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;");
  shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vMbWorld;");
}

export function makeGroundMaterial(a: MumbaiAssets) {
  const m = new THREE.MeshLambertMaterial({ map: a.ground });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uShore: shared.uShore, uGround: shared.uGround, uZoneData: shared.uZoneData, uZoneIds: shared.uZoneIds, uZoneGrid: shared.uZoneGrid, uHeat: shared.uHeat, uBounds: shared.uBounds, uNight: shared.uNight });
    withWorldPos(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform sampler2D uShore;
uniform vec4 uGround;
uniform float uNight;
${RAMP}
${ZONE_FN}`,
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
vec2 mbUv = vec2((vMbWorld.x - uGround.x) / uGround.z, 1.0 - (vMbWorld.z - uGround.y) / uGround.w);
if (texture2D(uShore, mbUv).r < 0.5) discard;
vec4 mbHeat = mbZoneOverlay(vMbWorld.xz);
diffuseColor.rgb = mix(diffuseColor.rgb, mbHeat.rgb, mbHeat.a);`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
totalEmissiveRadiance += mbHeat.rgb * mbHeat.a * 0.35 * uNight;`,
      );
  };
  m.customProgramCacheKey = () => "mb-ground";
  return m;
}

export function makeWaterMaterial() {
  return new THREE.ShaderMaterial({
    fog: true,
    lights: false,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      { uShore: { value: null }, uGround: { value: new THREE.Vector4() }, uTime: { value: 0 }, uNight: { value: 0 }, uDusk: { value: 0 }, uShoreScale: { value: 60 }, uSunDir: { value: new THREE.Vector3() }, uSunColor: { value: new THREE.Color() } },
    ]),
    vertexShader: /* glsl */ `
      #include <common>
      #include <fog_pars_vertex>
      varying vec3 vW;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vW = wp.xyz;
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <fog_pars_fragment>
      uniform sampler2D uShore;
      uniform vec4 uGround;
      uniform float uTime, uNight, uDusk, uShoreScale;
      uniform vec3 uSunDir, uSunColor;
      varying vec3 vW;
      ${RAMP}
      void main() {
        vec2 uv = vec2((vW.x - uGround.x) / uGround.z, 1.0 - (vW.z - uGround.y) / uGround.w);
        float s = texture2D(uShore, clamp(uv, 0.0, 1.0)).r;
        // Decode distance to land (world units) from the shore field.
        float e = clamp((0.5 - s) * 2.0 * 255.0 / 254.0, 0.0, 0.999);
        float d = -uShoreScale * log(1.0 - e);
        vec3 deep = mbSrgb(vec3(0.26, 0.55, 0.64));
        vec3 mid = mbSrgb(vec3(0.36, 0.70, 0.74));
        vec3 shallow = mbSrgb(vec3(0.55, 0.85, 0.80));
        vec3 col = mix(deep, mid, exp(-d / 90.0));
        col = mix(col, shallow, exp(-d / 14.0));
        // Gentle waves: two moving sine fields perturb a normal for the sun glint.
        float t = uTime;
        vec2 p = vW.xz;
        float w1 = sin(p.x * 0.11 + p.y * 0.07 + t * 0.9) + sin(p.x * -0.05 + p.y * 0.13 + t * 0.7);
        float w2 = sin(p.x * 0.31 - p.y * 0.23 + t * 1.6) * 0.5;
        vec3 n = normalize(vec3(cos(p.x * 0.11 + t) * 0.06 + w2 * 0.03, 1.0, sin(p.y * 0.13 + t * 0.8) * 0.06 + w1 * 0.02));
        vec3 view = normalize(cameraPosition - vW);
        vec3 h = normalize(view + normalize(uSunDir));
        float spec = pow(max(dot(n, h), 0.0), 180.0) * (1.0 - uNight * 0.85);
        col += uSunColor * spec * 0.55;
        // Ripple tint.
        col *= 0.97 + 0.03 * w1;
        // Foam: bands rolling toward the shore, fading out within ~4 world units (40 m).
        float foamBand = smoothstep(0.55, 1.0, sin(d * 1.3 - t * 1.4 + mbHash(floor(p / 9.0)) * 6.0));
        float foam = foamBand * exp(-d / 2.2) + smoothstep(0.9, 0.0, d) * 0.85;
        col = mix(col, vec3(0.97, 0.98, 0.97), clamp(foam, 0.0, 1.0) * 0.8);
        // Dusk warmth and night.
        col = mix(col, col * vec3(1.12, 0.92, 0.82), uDusk * 0.5);
        col = mix(col, col * vec3(0.16, 0.2, 0.32), uNight * 0.85);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}

/**
 * Buildings: per-vertex (style, shade) bytes choose a clay palette; walls of
 * mid-rise and tower styles get window bands that light up at night.
 * Styles: 0 low residential, 1 mid-rise, 2 glass tower, 3 shed, 4 heritage, 5 dense low-rise.
 */
export function makeBuildingMaterial(opts: { far?: boolean } = {}) {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uNight: shared.uNight, uDusk: shared.uDusk });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 aAttr;\nvarying vec2 vAttr;\nvarying vec3 vMbWorld;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvAttr = aAttr;\nvMbWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec2 vAttr;
varying vec3 vMbWorld;
uniform float uNight;
uniform float uDusk;
${RAMP}
vec3 mbPick(float r, vec3 a, vec3 b, vec3 c, vec3 d) { return r < 0.25 ? a : r < 0.5 ? b : r < 0.75 ? c : d; }`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
float style = floor(vAttr.x + 0.5);
float shade = vAttr.y / 255.0;
vec3 wn = normalize(cross(dFdx(vMbWorld), dFdy(vMbWorld)));
bool roof = abs(wn.y) > 0.6;
vec3 wall; vec3 top;
if (style < 0.5) { // low residential: Mumbai pastels
  wall = mbPick(shade, vec3(0.93, 0.89, 0.80), vec3(0.94, 0.84, 0.80), vec3(0.86, 0.89, 0.88), vec3(0.95, 0.91, 0.74));
  top = vec3(0.78, 0.76, 0.72);
} else if (style < 1.5) { // mid-rise
  wall = mbPick(shade, vec3(0.92, 0.90, 0.86), vec3(0.88, 0.86, 0.82), vec3(0.93, 0.88, 0.80), vec3(0.85, 0.88, 0.88));
  top = vec3(0.74, 0.73, 0.70);
} else if (style < 2.5) { // glass tower
  wall = mbPick(shade, vec3(0.62, 0.72, 0.78), vec3(0.70, 0.77, 0.80), vec3(0.78, 0.80, 0.80), vec3(0.58, 0.66, 0.72));
  top = vec3(0.62, 0.63, 0.64);
} else if (style < 3.5) { // sheds and depots
  wall = vec3(0.82, 0.81, 0.78);
  top = mbPick(shade, vec3(0.62, 0.68, 0.74), vec3(0.70, 0.70, 0.68), vec3(0.66, 0.52, 0.44), vec3(0.76, 0.76, 0.74));
} else if (style < 4.5) { // heritage basalt and sandstone
  wall = mbPick(shade, vec3(0.86, 0.78, 0.62), vec3(0.80, 0.72, 0.58), vec3(0.74, 0.70, 0.64), vec3(0.88, 0.82, 0.68));
  top = vec3(0.66, 0.44, 0.34);
} else { // dense low-rise: tarpaulin and tin roofs
  wall = mbPick(shade, vec3(0.86, 0.80, 0.72), vec3(0.78, 0.82, 0.84), vec3(0.88, 0.76, 0.70), vec3(0.80, 0.78, 0.70));
  top = mbPick(fract(shade * 7.31), vec3(0.30, 0.48, 0.72), vec3(0.62, 0.62, 0.60), vec3(0.62, 0.42, 0.34), vec3(0.72, 0.72, 0.70));
}
vec3 base = roof ? top : wall;
float win = 0.0;
float lit = 0.0;
${opts.far ? "" : `
if (!roof && style > 0.5 && style < 2.5) {
  float floorH = style > 1.5 ? 0.36 : 0.31;
  float fy = fract(vMbWorld.y / floorH);
  float along = dot(vMbWorld.xz, normalize(vec2(-wn.z, wn.x)));
  float fx = fract(along / (style > 1.5 ? 0.28 : 0.42));
  win = step(0.3, fy) * step(fy, 0.82) * step(0.18, fx) * step(fx, 0.82);
  vec2 cell = vec2(floor(vMbWorld.y / floorH), floor(along / 0.42));
  lit = step(0.55, mbHash(cell + shade * 13.0));
  vec3 glass = style > 1.5 ? vec3(0.38, 0.50, 0.58) : vec3(0.42, 0.47, 0.50);
  base = mix(base, glass, win * 0.75);
}`}
// Gentle variation so large districts do not look flat.
base *= 0.94 + 0.08 * shade;
diffuseColor.rgb *= mbSrgb(base);`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
totalEmissiveRadiance += mbSrgb(vec3(1.0, 0.78, 0.45)) * win * lit * uNight * 0.9;
${opts.far ? "totalEmissiveRadiance += mbSrgb(vec3(1.0, 0.8, 0.5)) * (roof ? 0.0 : 0.12) * uNight * step(0.5, style) * step(style, 2.5);" : ""}`,
      );
  };
  m.customProgramCacheKey = () => (opts.far ? "mb-building-far" : "mb-building");
  return m;
}

/**
 * Road ribbons: uv.x = distance along, uv.y = −1..1 across, uv.z (third
 * component) = distance remaining. aTag = class (0 motorway … 6 minor) + 16 for bridges.
 */
export function makeRoadMaterial() {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide, flatShading: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uNight: shared.uNight });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 aRoad;\nattribute float aTag;\nvarying vec3 vRoad;\nvarying float vTag;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvRoad = aRoad;\nvTag = aTag;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vRoad;\nvarying float vTag;\nuniform float uNight;\n${RAMP}`)
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
float cls = mod(vTag, 16.0);
bool bridge = vTag >= 15.5;
vec3 asphalt = cls < 0.5 ? vec3(0.44, 0.44, 0.46) : cls < 1.5 ? vec3(0.48, 0.48, 0.49) : cls < 2.5 ? vec3(0.53, 0.52, 0.52) : cls < 3.5 ? vec3(0.58, 0.57, 0.56) : vec3(0.64, 0.63, 0.61);
if (bridge) asphalt = mix(asphalt, vec3(0.70, 0.69, 0.66), 0.25);
float across = abs(vRoad.y);
float aa = fwidth(vRoad.y) * 1.5;
// Kerb / edge line.
float edge = smoothstep(0.86 - aa, 0.88, across);
vec3 col = mix(asphalt, vec3(0.86, 0.85, 0.80), edge * (cls < 4.5 ? 0.9 : 0.35));
// Centre dashes on two-way and wide roads.
if (cls < 4.5) {
  float dash = step(0.5, fract(vRoad.x / (cls < 1.5 ? 2.4 : 1.6)));
  float centre = 1.0 - smoothstep(0.035, 0.035 + aa, across);
  col = mix(col, cls < 1.5 ? vec3(0.95, 0.93, 0.86) : vec3(0.93, 0.83, 0.42), centre * dash * 0.85);
}
diffuseColor.rgb = mbSrgb(col);`,
      );
  };
  m.customProgramCacheKey = () => "mb-road";
  return m;
}

/** Rail ribbons: aTag = kind (0 suburban, 1 metro, 2 monorail) + 8 when elevated. */
export function makeRailMaterial() {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide, flatShading: true, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 aRoad;\nattribute float aTag;\nvarying vec3 vRoad;\nvarying float vTag;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvRoad = aRoad;\nvTag = aTag;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vRoad;\nvarying float vTag;\n${RAMP}`)
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
float kind = mod(vTag, 8.0);
bool elevated = vTag >= 7.5;
float across = abs(vRoad.y);
vec3 bed = elevated ? vec3(0.80, 0.79, 0.76) : vec3(0.58, 0.53, 0.48);
float sleeper = step(0.55, fract(vRoad.x / 0.07));
vec3 col = mix(bed, bed * 0.82, sleeper * step(across, 0.7));
float aa = fwidth(vRoad.y) * 1.2;
float rails = (1.0 - smoothstep(0.06, 0.06 + aa, abs(across - 0.42)));
col = mix(col, vec3(0.36, 0.36, 0.38), rails);
if (elevated) col = mix(col, vec3(0.88, 0.87, 0.84), smoothstep(0.82, 0.9, across));
if (kind > 0.5 && kind < 1.5 && elevated) col = mix(col, vec3(0.86, 0.85, 0.82), 0.25);
diffuseColor.rgb = mbSrgb(col);`,
      );
  };
  m.customProgramCacheKey = () => "mb-rail";
  return m;
}

/** Night lights as round glowing points (street lights, the Queen's Necklace, windows far away). */
export function makeGlowMaterial(size: number, color: string) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uNight: shared.uNight, uSize: { value: size }, uColor: { value: new THREE.Color(color) }, uScale: { value: 600 } },
    vertexShader: /* glsl */ `
      attribute float aKind;
      uniform float uSize, uScale;
      varying float vKind;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        vKind = aKind;
        float s = uSize * (aKind > 1.5 ? 1.6 : 1.0);
        gl_PointSize = clamp(s * uScale / -mv.z, 1.2, 26.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uNight;
      uniform vec3 uColor;
      varying float vKind;
      void main() {
        vec2 d = gl_PointCoord - 0.5;
        float r = length(d) * 2.0;
        float a = smoothstep(1.0, 0.0, r);
        a = a * a;
        vec3 c = vKind > 1.5 ? vec3(1.0, 0.86, 0.55) : uColor;
        gl_FragColor = vec4(c * (0.6 + 0.8 * (1.0 - r)), a * uNight);
      }`,
  });
}
