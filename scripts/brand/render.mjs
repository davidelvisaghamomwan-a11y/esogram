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

// App icon: full-bleed square; iOS/Android apply their own corner mask.
await write(
  'icon.png',
  1024,
  1024,
  `${gradientDefs}<rect width="1024" height="1024" fill="url(#brand)"/>${glyphAt({ size: 600, cx: 512, cy: 512, color: BRAND.white })}`
);

// Splash: the mark as a rounded tile, transparent around it so it sits on any
// splash background colour.
await write(
  'splash-icon.png',
  1024,
  1024,
  `${gradientDefs}<rect x="202" y="202" width="620" height="620" rx="140" fill="url(#brand)"/>${glyphAt({ size: 360, cx: 512, cy: 512, color: BRAND.white })}`
);

// Android adaptive icon: glyph alone on a transparent 512 canvas (inside the
// 66% safe zone), with the gradient provided as its own background layer.
await write(
  'android-icon-foreground.png',
  512,
  512,
  glyphAt({ size: 288, cx: 256, cy: 256, color: BRAND.white })
);
await write('android-icon-background.png', 512, 512, `${gradientDefs}<rect width="512" height="512" fill="url(#brand)"/>`);
await write(
  'android-icon-monochrome.png',
  432,
  432,
  glyphAt({ size: 252, cx: 216, cy: 216, color: BRAND.white })
);

// In-app mark, used by components/EsogramLogo next to the wordmark.
await write(
  'esogram-mark.png',
  256,
  256,
  `${gradientDefs}<rect width="256" height="256" rx="58" fill="url(#brand)"/>${glyphAt({ size: 150, cx: 128, cy: 128, color: BRAND.white })}`
);
