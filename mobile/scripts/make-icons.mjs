/**
 * Renders the Aura mark (the website's logo: a teal ring with two air waves,
 * components/dashboard/TopNavigation.tsx) into the app icon, Android adaptive
 * icon layers and splash image. Run from mobile/: node scripts/make-icons.mjs
 * (uses sharp from the website's dependencies).
 */
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";

const require = createRequire(path.resolve(fileURLToPath(import.meta.url), "../../../package.json"));
const sharp = require("sharp");
const out = (f) => path.resolve(fileURLToPath(import.meta.url), "../../assets/images", f);

const TEAL = "#0e7490";
const INK = "#141920";
const PAPER = "#fbfaf8";

/** The mark on a 26-unit grid, scaled to `size` and centred in a `canvas` square. */
function mark({ canvas, size, ring = TEAL, wave1 = TEAL, wave2 = INK, wave2Opacity = 0.55, bg = null }) {
  const s = size / 26;
  const o = (canvas - size) / 2;
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${canvas}" height="${canvas}" viewBox="0 0 ${canvas} ${canvas}">
  ${bg ? `<rect width="${canvas}" height="${canvas}" fill="${bg}"/>` : ""}
  <g transform="translate(${o} ${o}) scale(${s})" fill="none" stroke-linecap="round" stroke-width="1.6">
    <circle cx="13" cy="13" r="11.5" stroke="${ring}"/>
    <path d="M5 15.5c2.4-2.6 4.6-2.6 7 0s4.6 2.6 7 0" stroke="${wave1}"/>
    <path d="M7 10.5c2-2 4-2 6 0s4 2 6 0" stroke="${wave2}" opacity="${wave2Opacity}"/>
  </g>
</svg>`);
}

const jobs = [
  // Store / legacy icon: the mark on paper.
  ["icon.png", mark({ canvas: 1024, size: 640, bg: PAPER })],
  // Adaptive icon: foreground inside the 66% safe zone, plain paper background.
  ["android-icon-foreground.png", mark({ canvas: 1024, size: 560 })],
  ["android-icon-background.png", Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"><rect width="1024" height="1024" fill="${PAPER}"/></svg>`)],
  ["android-icon-monochrome.png", mark({ canvas: 1024, size: 560, ring: "#fff", wave1: "#fff", wave2: "#fff", wave2Opacity: 0.7 })],
  ["splash-icon.png", mark({ canvas: 512, size: 400 })],
  ["favicon.png", mark({ canvas: 64, size: 56, bg: PAPER })],
];
for (const [file, svg] of jobs) {
  await sharp(svg).png().toFile(out(file));
  console.log("wrote", file);
}
