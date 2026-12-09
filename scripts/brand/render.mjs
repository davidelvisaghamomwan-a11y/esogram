// Generates the Esogram brand assets from code-drawn SVG, so every icon is
// reproducible instead of being an opaque binary someone has to re-cut by hand.
//
// Usage: node scripts/brand/render.mjs   (needs `sharp` available)
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const OUT_DIR = path.join('assets', 'images');

const BRAND = {
  amber: '#FFB020',
  coral: '#FF4D6D',
  violet: '#7B2FF7',
  ink: '#0B0B12',
  white: '#FFFFFF',
};

const gradientDefs = `
  <defs>
    <linearGradient id="brand" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${BRAND.amber}"/>
      <stop offset="50%" stop-color="${BRAND.coral}"/>
      <stop offset="100%" stop-color="${BRAND.violet}"/>
    </linearGradient>
  </defs>`;

// A camera body with a lens ring and a viewfinder bump, drawn on a 512 grid.
// Pure geometry so it stays crisp at 24px and at 1024px.
const glyph = (color) => `
  <g fill="none" stroke="${color}" stroke-width="26" stroke-linejoin="round" stroke-linecap="round">
    <rect x="112" y="156" width="288" height="212" rx="52"/>
    <circle cx="256" cy="262" r="62"/>
    <path d="M196 156 L216 124 L296 124 L316 156"/>
  </g>
  <circle cx="352" cy="200" r="13" fill="${color}"/>`;

const glyphAt = ({ size, cx, cy, color }) => {
  const scale = size / 512;
  return `<g transform="translate(${cx - size / 2} ${cy - size / 2}) scale(${scale})">${glyph(color)}</g>`;
};

const svg = (width, height, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`;

const write = async (name, width, height, body) => {
  const file = path.join(OUT_DIR, name);
  await sharp(Buffer.from(svg(width, height, body)))
    .png({ compressionLevel: 9 })
    .toFile(file);
  console.log(`wrote ${file}`);
};

await mkdir(OUT_DIR, { recursive: true });

/* -------------------------------------------------------------------------- */
/* Splash artwork: dark field with two blurred gradient glows in the corners.  */
/* -------------------------------------------------------------------------- */

const SPLASH_W = 1179;
const SPLASH_H = 2556;

const splashDefs = `
  <defs>
    <linearGradient id="glowWarm" x1="0" y1="0.4" x2="1" y2="0">
      <stop offset="0%" stop-color="#5C13B8"/>
      <stop offset="24%" stop-color="#C81CFF"/>
      <stop offset="46%" stop-color="#FF2D9B"/>
      <stop offset="66%" stop-color="#FF7A2F"/>
      <stop offset="84%" stop-color="#FFC53D"/>
      <stop offset="100%" stop-color="#FFD966"/>
    </linearGradient>
    <linearGradient id="glowViolet" x1="0" y1="0.5" x2="1" y2="0">
      <stop offset="0%" stop-color="#350C82"/>
      <stop offset="38%" stop-color="#7B2FF7"/>
      <stop offset="70%" stop-color="#C21CF2"/>
      <stop offset="100%" stop-color="#FF2D9B"/>
    </linearGradient>
    <linearGradient id="glowHot" x1="0" y1="0.5" x2="1" y2="0">
      <stop offset="0%" stop-color="#C21CF2"/>
      <stop offset="45%" stop-color="#FF2D9B"/>
      <stop offset="100%" stop-color="#FF9A2E"/>
    </linearGradient>
    <radialGradient id="splashBase" cx="50%" cy="48%" r="70%">
      <stop offset="0%" stop-color="#0E0A1C"/>
      <stop offset="55%" stop-color="#07050F"/>
      <stop offset="100%" stop-color="#040308"/>
    </radialGradient>
  </defs>`;

// One corner sweep. The second corner is the same shape rotated 180 degrees,
// exactly like the reference artwork.
const cornerSweep = (flipped) => `
  <g transform="${flipped ? `translate(${SPLASH_W} ${SPLASH_H}) rotate(180)` : ''}">
    <path d="M 900 -520 C 820 -140 600 130 250 280 C 0 385 -260 420 -520 400"
          fill="none" stroke="url(#glowViolet)" stroke-width="300" stroke-linecap="butt" opacity="0.40"/>
    <path d="M 760 -430 C 660 -70 430 175 60 320 C -170 410 -400 435 -600 420"
          fill="none" stroke="url(#glowWarm)" stroke-width="170" stroke-linecap="round"/>
    <path d="M 620 -370 C 520 -60 320 160 20 280"
          fill="none" stroke="url(#glowHot)" stroke-width="78" stroke-linecap="round" opacity="0.95"/>
  </g>`;

const splashShapes = await sharp(
  Buffer.from(
    svg(
      SPLASH_W,
      SPLASH_H,
      `${splashDefs}<g>${cornerSweep(false)}${cornerSweep(true)}</g>`
    )
  )
)
  .blur(26)
  .png()
  .toBuffer();

const splashBase = await sharp({
  create: {
    width: SPLASH_W,
    height: SPLASH_H,
    channels: 4,
    background: BRAND.ink,
  },
})
  .composite([
    {
      input: Buffer.from(
        svg(SPLASH_W, SPLASH_H, `${splashDefs}<rect width="${SPLASH_W}" height="${SPLASH_H}" fill="url(#splashBase)"/>`)
      ),
    },
    { input: splashShapes, blend: 'screen' },
  ])
  .png({ compressionLevel: 9 })
  .toFile(path.join(OUT_DIR, 'splash-background.png'));
console.log(`wrote ${path.join(OUT_DIR, 'splash-background.png')}`);

// The native splash and the in-app lockup both use logo-mark-white.png below.

/* -------------------------------------------------------------------------- */
/* Monochrome logo mark for the login screen and the feed header.             */
/* One flat orbit "e" that reads at 24px and at 1024px, in black or in white.  */
/* -------------------------------------------------------------------------- */

// Bold orbit ring: it starts just under the dot, curls down to the ring, sweeps
// around the "e" and tucks behind it at the lower right.
const RING_CX = 246;
const RING_CY = 304;
const RING_RX = 206;
const RING_RY = 68;
const RING_TILT = (-8 * Math.PI) / 180;

const ringPoint = (deg) => {
  const t = (deg * Math.PI) / 180;
  const x = RING_CX + RING_RX * Math.cos(t) * Math.cos(RING_TILT) - RING_RY * Math.sin(t) * Math.sin(RING_TILT);
  const y = RING_CY + RING_RX * Math.cos(t) * Math.sin(RING_TILT) + RING_RY * Math.sin(t) * Math.cos(RING_TILT);
  return `${Math.round(x * 10) / 10} ${Math.round(y * 10) / 10}`;
};

const ringSweep = [];
for (let deg = -28; deg >= -322; deg -= 3) ringSweep.push(ringPoint(deg));
const ringJoin = ringPoint(-28);
const ringPath = `M 430 198 C 436 222 430 240 ${ringJoin} L ${ringSweep.join(' L ')}`;

const logoMark = (color) => `
  <path d="${ringPath}" fill="none" stroke="${color}" stroke-width="32"
    stroke-linecap="round" stroke-linejoin="round"/>
  <g fill="none" stroke="${color}" stroke-linecap="round" stroke-width="52">
    <path d="M 316 244 H 120"/>
    <path d="M 311.4 208.6 A 98 98 0 1 0 292.1 313.6"/>
  </g>
  <circle cx="436" cy="150" r="21" fill="${color}"/>`;

// The mark is trimmed to its ink, so the file aspect is the mark aspect.
const writeLogoMark = async (name, color) => {
  const buffer = await sharp(Buffer.from(svg(512, 512, logoMark(color)))).png().toBuffer();
  const file = path.join(OUT_DIR, name);
  await sharp(buffer)
    .trim({ threshold: 1 })
    .extend({ top: 8, bottom: 8, left: 8, right: 8, background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png({ compressionLevel: 9 })
    .toFile(file);
  console.log(`wrote ${file}`);
};

await writeLogoMark('logo-mark-black.png', '#000000');
await writeLogoMark('logo-mark-white.png', '#FFFFFF');

/* -------------------------------------------------------------------------- */
/* Launcher icon: flat dark tile with the flat white mark.                     */
/* -------------------------------------------------------------------------- */

// Ink box of the mark on its 512 grid, used to scale it into any canvas.
const MARK_BOX = { x0: 24, x1: 470, y0: 120, y1: 400 };

const markGroup = (color, targetWidth, cx, cy) => {
  const scale = targetWidth / (MARK_BOX.x1 - MARK_BOX.x0);
  const mx = (MARK_BOX.x0 + MARK_BOX.x1) / 2;
  const my = (MARK_BOX.y0 + MARK_BOX.y1) / 2;
  return `<g transform="translate(${cx - mx * scale} ${cy - my * scale}) scale(${scale})">${logoMark(color)}</g>`;
};

const ICON = 1024;
const ICON_MARK_WIDTH = 470;

// Launcher tile, also the web favicon.
await sharp(
  Buffer.from(
    svg(
      ICON,
      ICON,
      `<rect width="${ICON}" height="${ICON}" rx="228" fill="#0B0B12"/>${markGroup('#FFFFFF', ICON_MARK_WIDTH, ICON / 2, ICON / 2)}`
    )
  )
)
  .png({ compressionLevel: 9 })
  .toFile(path.join(OUT_DIR, 'icon.png'));
console.log(`wrote ${path.join(OUT_DIR, 'icon.png')}`);

// Android adaptive icon: mark on transparency inside the safe zone, flat dark
// background layer, and the one-colour silhouette for themed icons.
await write(
  'android-icon-foreground.png',
  ICON,
  ICON,
  markGroup('#FFFFFF', ICON_MARK_WIDTH, ICON / 2, ICON / 2)
);
await write('android-icon-background.png', 512, 512, '<rect width="512" height="512" fill="#0B0B12"/>');
await write(
  'android-icon-monochrome.png',
  ICON,
  ICON,
  markGroup('#FFFFFF', ICON_MARK_WIDTH, ICON / 2, ICON / 2)
);

await write(
  'esogram-mark.png',
  256,
  256,
  `${gradientDefs}<rect width="256" height="256" rx="58" fill="url(#brand)"/>${glyphAt({ size: 150, cx: 128, cy: 128, color: BRAND.white })}`
);
