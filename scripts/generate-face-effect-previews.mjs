/**
 * Regenerate every effect thumbnail as the shared sample face photo with the
 * effect applied. Each effect gets its own overlay so no two grid items share
 * artwork. Run: node scripts/generate-face-effect-previews.mjs
 */
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const face = join(root, 'assets/images/filter-sample.jpg');
const sizes = 256;

const wrap = (body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${sizes}" height="${sizes}" viewBox="0 0 256 256">${body}</svg>`;
const star = (x, y, r, color, opacity = 1) => `<path d="M${x} ${y - r} L${x + r * 0.28} ${y - r * 0.28} L${x + r} ${y} L${x + r * 0.28} ${y + r * 0.28} L${x} ${y + r} L${x - r * 0.28} ${y + r * 0.28} L${x - r} ${y} L${x - r * 0.28} ${y - r * 0.28}Z" fill="${color}" opacity="${opacity}"/>`;
const heart = (x, y, s, color, opacity = 1) => `<path d="M${x} ${y + s * 0.75} C${x - s * 1.3} ${y - s * 0.1} ${x - s * 0.7} ${y - s * 0.95} ${x} ${y - s * 0.25} C${x + s * 0.7} ${y - s * 0.95} ${x + s * 1.3} ${y - s * 0.1} ${x} ${y + s * 0.75}Z" fill="${color}" opacity="${opacity}"/>`;
const butterfly = (x, y, s, c1, c2) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M0 0C-14-12-22-2-10 6C-18 10-10 20 0 8Z" fill="${c1}"/><path d="M0 0C14-12 22-2 10 6C18 10 10 20 0 8Z" fill="${c2}"/><ellipse cx="0" cy="3" rx="2" ry="8" fill="#111827"/></g>`;
const confetti = (seed = 1) => {
  const colors = ['#f59e0b', '#22c55e', '#3b82f6', '#ec4899', '#a855f7', '#fde047'];
  let out = '';
  for (let i = 0; i < 26; i++) {
    const x = (i * 53 * seed) % 248 + 4;
    const y = (i * 97 * seed) % 248 + 4;
    const c = colors[i % colors.length];
    out += i % 3 === 0
      ? `<circle cx="${x}" cy="${y}" r="4" fill="${c}"/>`
      : `<rect x="${x}" y="${y}" width="9" height="4" rx="1" fill="${c}" transform="rotate(${(i * 37) % 180} ${x} ${y})"/>`;
  }
  return out;
};
const bokeh = (seed = 1) => {
  let out = '';
  for (let i = 0; i < 16; i++) {
    const x = (i * 47 * seed) % 246 + 5;
    const y = (i * 83 * seed) % 246 + 5;
    const r = 6 + (i % 5) * 4;
    out += `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" opacity="${0.12 + (i % 4) * 0.05}"/>`;
  }
  return out;
};
const vignette = (opacity = 0.45) => `<rect width="256" height="256" fill="none" stroke="#000" stroke-width="52" opacity="${opacity}"/>`;
const scanlines = () => Array.from({ length: 32 }, (_, i) => `<rect x="0" y="${i * 8}" width="256" height="2" fill="#fff" opacity=".13"/>`).join('');
const googly = `<g><circle cx="100" cy="104" r="22" fill="#fff" stroke="#111" stroke-width="3"/><circle cx="157" cy="104" r="22" fill="#fff" stroke="#111" stroke-width="3"/><circle cx="107" cy="109" r="8" fill="#111"/><circle cx="164" cy="109" r="8" fill="#111"/></g>`;

const overlays = {
  // Camera/Practice effects.
  sparkle: wrap(`${vignette(0.15)}${star(52, 58, 16, '#fff')}${star(204, 74, 12, '#fde68a')}${star(70, 202, 11, '#fff')}${star(194, 194, 15, '#f9a8d4')}${star(128, 30, 9, '#fff')}${star(218, 140, 8, '#fff')}${star(36, 146, 9, '#fff')}`),
  glow: wrap(`<radialGradient id="g" cx="50%" cy="48%" r="60%"><stop stop-color="#fff7d6" stop-opacity=".45"/><stop offset="1" stop-color="#ffb347" stop-opacity="0"/></radialGradient><rect width="256" height="256" fill="url(#g)"/>${star(60, 70, 9, '#fff')}${star(200, 90, 8, '#fff')}${star(188, 200, 7, '#fff')}`),
  vintage: wrap(`<rect width="256" height="256" fill="#7a4b22" opacity=".28"/><rect width="256" height="256" fill="none" stroke="#f5deb3" stroke-width="18" opacity=".38"/>${vignette(0.55)}<rect x="12" y="12" width="232" height="232" fill="none" stroke="#3b2412" stroke-width="3" opacity=".6"/>${star(194, 54, 7, '#fef3c7')}`),
  blur: wrap(`<circle cx="128" cy="124" r="106" fill="#dbeafe" opacity=".16"/><circle cx="128" cy="124" r="78" fill="none" stroke="#bfdbfe" stroke-width="16" opacity=".3"/>${bokeh(3)}`),
  neon: wrap(`<rect width="256" height="256" fill="none" stroke="#22d3ee" stroke-width="10" opacity=".85"/><rect x="8" y="8" width="240" height="240" fill="none" stroke="#ff2df7" stroke-width="4" opacity=".9"/>${star(50, 70, 12, '#22d3ee')}${star(204, 80, 12, '#ff2df7')}${star(70, 204, 9, '#ff2df7')}${star(196, 194, 9, '#22d3ee')}`),
  dreamy: wrap(`<rect width="256" height="256" fill="#f9a8d4" opacity=".18"/><radialGradient id="d" cx="50%" cy="45%" r="72%"><stop stop-color="#fff" stop-opacity=".35"/><stop offset="1" stop-color="#c084fc" stop-opacity="0"/></radialGradient><rect width="256" height="256" fill="url(#d)"/>${bokeh(2)}${star(54, 68, 10, '#fff')}${star(206, 210, 9, '#fff')}`),
  film: wrap(`<rect width="256" height="256" fill="#6b4f2a" opacity=".24"/><rect width="256" height="22" fill="#111" opacity=".75"/><rect y="234" width="256" height="22" fill="#111" opacity=".75"/>${Array.from({ length: 12 }, (_, i) => `<rect x="${i * 22 + 5}" y="6" width="9" height="9" rx="2" fill="#f5deb3" opacity=".8"/>`).join('')}${vignette(0.55)}`),
  sunset: wrap(`<linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#ff512f" stop-opacity=".4"/><stop offset=".55" stop-color="#f09819" stop-opacity=".16"/><stop offset="1" stop-color="#8e2de2" stop-opacity=".32"/></linearGradient><rect width="256" height="256" fill="url(#s)"/><circle cx="200" cy="52" r="26" fill="#ffe08a" opacity=".75"/>`),
  confetti: wrap(confetti(1)),
  prism: wrap(`<g opacity=".44" transform="rotate(-18 128 128)"><rect x="-60" y="20" width="380" height="26" fill="#ff3b30"/><rect x="-60" y="46" width="380" height="26" fill="#ff9500"/><rect x="-60" y="72" width="380" height="26" fill="#ffcc00"/><rect x="-60" y="98" width="380" height="26" fill="#34c759"/><rect x="-60" y="124" width="380" height="26" fill="#007aff"/><rect x="-60" y="150" width="380" height="26" fill="#af52de"/></g><rect width="256" height="256" fill="#fff" opacity=".08"/>`),
  aurora: wrap(`<path d="M-20 70C50 12 106 118 174 48S246 34 280 82" fill="none" stroke="#34d399" stroke-width="34" opacity=".3" stroke-linecap="round"/><path d="M-20 120C58 64 100 164 176 94S246 92 280 136" fill="none" stroke="#a78bfa" stroke-width="26" opacity=".32" stroke-linecap="round"/><path d="M-20 176C64 116 112 212 190 142" fill="none" stroke="#22d3ee" stroke-width="12" opacity=".42" stroke-linecap="round"/>${star(54, 52, 8, '#fff')}${star(210, 66, 7, '#fff')}`),

  // Extra editorial/mock effects.
  glitter: wrap(`${vignette(0.18)}${confetti(2)}<g fill="#ffe08a">${Array.from({ length: 36 }, (_, i) => `<circle cx="${(i * 73) % 252}" cy="${(i * 109) % 252}" r="${1.7 + (i % 3)}"/>`).join('')}</g>${star(56, 62, 12, '#fff7c2')}${star(202, 72, 11, '#fff7c2')}${star(78, 200, 10, '#fff7c2')}${star(198, 196, 12, '#fff7c2')}`),
  'golden-hour': wrap(`<linearGradient id="gh" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#ff9f43" stop-opacity=".42"/><stop offset=".5" stop-color="#ffd166" stop-opacity=".28"/><stop offset="1" stop-color="#d95763" stop-opacity=".32"/></linearGradient><rect width="256" height="256" fill="url(#gh)"/><circle cx="214" cy="42" r="38" fill="#fff3b0" opacity=".68"/><g stroke="#ffe8a8" stroke-width="5" opacity=".55" stroke-linecap="round"><path d="M214 0v-6M246 12l6-6M256 44h6M180 12l-6-6"/></g>`),
  'tokyo-neon': wrap(`<linearGradient id="tn" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#2d0a4e" stop-opacity=".45"/><stop offset="1" stop-color="#0a1f44" stop-opacity=".38"/></linearGradient><rect width="256" height="256" fill="url(#tn)"/><rect x="8" y="42" width="18" height="76" rx="4" fill="#ff3dbe"/><rect x="30" y="66" width="10" height="42" rx="3" fill="#3cf2ff"/><rect x="222" y="54" width="22" height="64" rx="4" fill="#3cf2ff"/><rect x="230" y="128" width="10" height="34" rx="3" fill="#ff3dbe"/><path d="M0 204h256" stroke="#ff5fb2" stroke-width="2" opacity=".7"/><g stroke="#ff2d95" stroke-width="4" opacity=".6"><path d="M20 214v30M64 218v26M104 212v32M148 218v26M190 214v30M230 218v26"/></g>`),
  'soft-focus': wrap(`<radialGradient id="sf" cx="50%" cy="45%" r="70%"><stop stop-color="#fff" stop-opacity=".36"/><stop offset="1" stop-color="#e9d5ff" stop-opacity=".12"/></radialGradient><rect width="256" height="256" fill="url(#sf)"/>${bokeh(4)}${vignette(0.18)}`),
  vhs: wrap(`${scanlines()}<rect width="256" height="256" fill="#163b48" opacity=".16"/><rect x="12" y="12" width="60" height="22" rx="4" fill="#ff4d6d" opacity=".82"/><circle cx="24" cy="23" r="4" fill="#fff"/><rect x="194" y="220" width="46" height="18" rx="3" fill="#6dfbff" opacity=".48"/><path d="M0 42h256M112 196h70M0 28h50" stroke="#fff" stroke-width="3" opacity=".45"/>`),

  // AR effects.
  'trending-pulse-hearts': wrap(`<rect width="256" height="256" fill="#ff2d55" opacity=".12"/>${heart(58, 68, 18, '#ff2d55')}${heart(202, 78, 16, '#ff7aa8')}${heart(68, 200, 15, '#ff7aa8')}${heart(196, 188, 19, '#ff2d55')}${heart(128, 28, 12, '#fff')}${heart(100, 144, 7, '#ff2d55')}`),
  'trending-neon-shades': wrap(`<g><path d="M66 94h124l-9 30c-4 12-20 12-24 0l-7-18-7 18c-4 12-20 12-24 0Z" fill="#111827" stroke="#00e5ff" stroke-width="4"/><path d="M76 102h44" stroke="#ff2df7" stroke-width="4" stroke-linecap="round"/><path d="M136 102h44" stroke="#00e5ff" stroke-width="4" stroke-linecap="round"/></g>${star(52, 68, 9, '#00e5ff')}${star(204, 74, 9, '#ff2df7')}`),
  'new-aurora-butterflies': wrap(`<path d="M-20 76C48 18 106 122 176 52S246 42 280 88" fill="none" stroke="#22d3ee" stroke-width="24" opacity=".32"/><path d="M-20 126C58 72 102 170 178 98" fill="none" stroke="#7c3aed" stroke-width="18" opacity=".35"/>${butterfly(58, 68, 1.3, '#f0abfc', '#22d3ee')}${butterfly(200, 82, 1.1, '#7c3aed', '#f0abfc')}${butterfly(76, 194, 1.0, '#22d3ee', '#f0abfc')}${butterfly(190, 190, 1.2, '#f0abfc', '#7c3aed')}`),
  'new-golden-halo': wrap(`<ellipse cx="128" cy="40" rx="74" ry="19" fill="none" stroke="#fde68a" stroke-width="13" opacity=".95"/><ellipse cx="128" cy="40" rx="74" ry="19" fill="none" stroke="#fff" stroke-width="4" opacity=".8"/><g fill="#fde68a">${Array.from({ length: 18 }, (_, i) => `<circle cx="${40 + ((i * 47) % 176)}" cy="${58 + ((i * 31) % 170)}" r="2.5"/>`).join('')}</g>`),
  'mask-cat': wrap(`<path d="M74 78 68 24l46 38Z" fill="#1f2937"/><path d="M182 78 188 24l-46 38Z" fill="#1f2937"/><path d="M76 68 73 40l26 21Z" fill="#f9a8d4"/><path d="M180 68 183 40l-26 21Z" fill="#f9a8d4"/><g stroke="#fff" stroke-width="2.5" stroke-linecap="round"><path d="M58 132 26 124M58 144 24 150M62 152 32 168M198 132l32-8M198 144l34 6M194 152l30 16"/></g><path d="M120 140q8-8 16 0-8 6-16 0Z" fill="#f9a8d4"/>`),
  'mask-superhero': wrap(`<path d="M56 84c30-18 114-18 144 0l-10 48c-40 20-84 20-124 0Z" fill="#2563eb" opacity=".88" stroke="#111827" stroke-width="4"/><path d="M80 102h40l-8 20-32-4Z" fill="#facc15"/><path d="M136 102h40l0 16-32 4Z" fill="#facc15"/><path d="M56 84 30 62M200 84l26-22" stroke="#dc2626" stroke-width="8" stroke-linecap="round"/>`),
  'animal-puppy': wrap(`<ellipse cx="64" cy="86" rx="26" ry="58" transform="rotate(16 64 86)" fill="#b45309"/><ellipse cx="192" cy="86" rx="26" ry="58" transform="rotate(-16 192 86)" fill="#b45309"/><ellipse cx="67" cy="96" rx="12" ry="34" transform="rotate(16 67 96)" fill="#fef3c7" opacity=".7"/><ellipse cx="189" cy="96" rx="12" ry="34" transform="rotate(-16 189 96)" fill="#fef3c7" opacity=".7"/><ellipse cx="128" cy="140" rx="15" ry="11" fill="#111827"/><path d="M128 151c0 16-10 18-12 10M128 151c0 16 10 18 12 10" fill="none" stroke="#fb7185" stroke-width="5" stroke-linecap="round"/>`),
  'animal-bunny': wrap(`<ellipse cx="86" cy="42" rx="20" ry="58" transform="rotate(-8 86 42)" fill="#f5f3ff" stroke="#d8b4fe" stroke-width="3"/><ellipse cx="170" cy="42" rx="20" ry="58" transform="rotate(8 170 42)" fill="#f5f3ff" stroke="#d8b4fe" stroke-width="3"/><ellipse cx="86" cy="46" rx="9" ry="38" transform="rotate(-8 86 46)" fill="#f9a8d4"/><ellipse cx="170" cy="46" rx="9" ry="38" transform="rotate(8 170 46)" fill="#f9a8d4"/><ellipse cx="128" cy="142" rx="12" ry="9" fill="#be185d"/><g stroke="#fff" stroke-width="2"><path d="M56 136 28 130M56 146 28 152M200 136l28-6M200 146l28 6"/></g>`),
  'beauty-glow': wrap(`<radialGradient id="bg" cx="50%" cy="46%" r="58%"><stop stop-color="#fff" stop-opacity=".44"/><stop offset="1" stop-color="#fbcfe8" stop-opacity="0"/></radialGradient><rect width="256" height="256" fill="url(#bg)"/>${star(58, 66, 9, '#fff')}${star(204, 78, 8, '#fff')}${star(70, 198, 7, '#fff')}${star(194, 196, 9, '#fff')}`),
  'beauty-rose': wrap(`<ellipse cx="98" cy="134" rx="20" ry="12" fill="#fb7185" opacity=".42"/><ellipse cx="158" cy="134" rx="20" ry="12" fill="#fb7185" opacity=".42"/><ellipse cx="128" cy="152" rx="20" ry="8" fill="#be123c" opacity=".45"/>${heart(52, 72, 12, '#fb7185')}${heart(204, 82, 11, '#fecdd3')}${heart(70, 198, 10, '#fecdd3')}${heart(194, 192, 12, '#fb7185')}`),
  'funny-big-eyes': wrap(googly),
  'funny-mustache': wrap(`<path d="M82 144c12-14 30-14 46 0 16-14 34-14 46 0-6 16-22 18-34 10-5-4-7-8-12-8s-7 4-12 8c-12 8-28 6-34-10Z" fill="#111827"/><circle cx="176" cy="104" r="20" fill="none" stroke="#f59e0b" stroke-width="4"/><path d="M188 92 166 116" stroke="#f59e0b" stroke-width="4"/>`),
  'char-robot': wrap(`<rect x="56" y="72" width="144" height="118" rx="18" fill="none" stroke="#38bdf8" stroke-width="7"/><rect x="76" y="30" width="104" height="34" rx="10" fill="#e2e8f0" opacity=".9"/><circle cx="102" cy="47" r="7" fill="#f43f5e"/><circle cx="128" cy="47" r="7" fill="#38bdf8"/><rect x="74" y="96" width="108" height="22" rx="11" fill="#111827" stroke="#38bdf8" stroke-width="3"/><circle cx="100" cy="107" r="6" fill="#38bdf8"/><circle cx="156" cy="107" r="6" fill="#f43f5e"/><path d="M56 132h-18M200 132h18M56 82 38 66M200 82l18-16" stroke="#e2e8f0" stroke-width="5" stroke-linecap="round"/>`),
  'char-dragon': wrap(`<path d="M84 72 66 26l40 22Z" fill="#22c55e"/><path d="M172 72l18-46-40 22Z" fill="#22c55e"/><path d="M74 76 64 44l25 14Z" fill="#fde047"/><path d="M182 76l10-32-25 14Z" fill="#fde047"/><path d="M40 124c-20-22-22-48-6-64 2 22 14 36 30 42M216 124c20-22 22-48 6-64-2 22-14 36-30 42" fill="none" stroke="#f97316" stroke-width="9" stroke-linecap="round"/><path d="M88 154c10 12 66 12 80 0" fill="none" stroke="#f97316" stroke-width="6" stroke-linecap="round"/>`),
  'neon-horns': wrap(`<path d="M92 74C86 42 74 26 58 16c24 2 44 18 54 48Z" fill="#ff1f8f" stroke="#22d3ee" stroke-width="4"/><path d="M164 74c6-32 18-48 34-58-24 2-44 18-54 48Z" fill="#7c3aed" stroke="#ff1f8f" stroke-width="4"/><path d="M72 132h112" stroke="#22d3ee" stroke-width="4" opacity=".8"/>`),
  'neon-visor': wrap(`<path d="M44 96c34-20 134-20 168 0l-6 44c-44 18-112 18-156 0Z" fill="#0b1020" opacity=".9" stroke="#22d3ee" stroke-width="5"/><path d="M62 112h132M70 124h60M146 124h40" stroke="#ff2df7" stroke-width="3" opacity=".85"/><path d="M44 96 28 82M212 96l16-14" stroke="#22d3ee" stroke-width="5"/>`),
  'magic-stars': wrap(`${star(54, 62, 17, '#fde047')}${star(204, 74, 15, '#a855f7')}${star(70, 202, 14, '#fff')}${star(196, 194, 17, '#fde047')}${star(128, 30, 11, '#a855f7')}${star(34, 140, 9, '#fff')}${star(224, 144, 9, '#fff')}${star(124, 228, 8, '#fde047')}`),
  'magic-portal': wrap(`<circle cx="128" cy="126" r="108" fill="none" stroke="#a855f7" stroke-width="10" opacity=".75"/><circle cx="128" cy="126" r="94" fill="none" stroke="#22d3ee" stroke-width="4" opacity=".9"/><circle cx="128" cy="126" r="118" fill="none" stroke="#f0abfc" stroke-width="3" opacity=".7"/>${star(128, 18, 10, '#fff')}${star(20, 126, 9, '#fff')}${star(236, 126, 9, '#fff')}${star(128, 238, 10, '#fff')}`),
  'fire-breath': wrap(`<path d="M96 158c-20 16-30 38-22 58 10-18 18-22 26-24-4 16 2 28 12 36 0-18 8-24 18-28 4 12 12 18 22 20-10-16-10-32 2-48-20 12-38 4-58-14Z" fill="#f97316" opacity=".9"/><path d="M110 172c-8 10-12 24-8 38 8-10 12-14 18-16-2 10 2 18 8 24 0-12 4-18 10-22 2 8 8 14 14 16-6-12-4-24 4-36-12 8-28 4-46-4Z" fill="#fde047"/>`),
  'smoke-halo': wrap(`<ellipse cx="128" cy="34" rx="78" ry="18" fill="none" stroke="#e5e7eb" stroke-width="12" opacity=".65"/><ellipse cx="128" cy="34" rx="92" ry="26" fill="none" stroke="#fff" stroke-width="5" opacity=".45"/><ellipse cx="128" cy="34" rx="62" ry="11" fill="none" stroke="#a78bfa" stroke-width="5" opacity=".6"/>${bokeh(5)}`),
  'hearts-float': wrap(`${heart(54, 66, 16, '#fb7185')}${heart(204, 76, 15, '#f472b6')}${heart(68, 198, 14, '#f9a8d4')}${heart(198, 190, 17, '#fb7185')}${heart(128, 28, 11, '#f472b6')}${heart(224, 134, 10, '#f9a8d4')}${heart(32, 136, 10, '#fb7185')}`),
  'particles-confetti': wrap(confetti(3)),
  'bg-galaxy': wrap(`<rect width="256" height="256" fill="#1e1b4b" opacity=".42"/><ellipse cx="56" cy="62" rx="60" ry="24" fill="#7c3aed" opacity=".38"/><ellipse cx="206" cy="196" rx="68" ry="28" fill="#22d3ee" opacity=".30"/><ellipse cx="186" cy="66" rx="44" ry="44" fill="#c084fc" opacity=".26"/>${Array.from({ length: 34 }, (_, i) => star((i * 67) % 248 + 4, (i * 97) % 248 + 4, 2 + (i % 3), '#fff', 0.75)).join('')}`),
  'bg-neon-frame': wrap(`<rect x="10" y="10" width="236" height="236" rx="12" fill="none" stroke="#ff2d95" stroke-width="8"/><rect x="20" y="20" width="216" height="216" rx="8" fill="none" stroke="#00e5ff" stroke-width="3"/><rect x="6" y="6" width="244" height="244" rx="14" fill="none" stroke="#fde047" stroke-width="2" opacity=".7"/>${bokeh(6)}`),
  'anim-rainbow': wrap(`<path d="M24 120c10-56 50-92 104-92s94 36 104 92" fill="none" stroke="#ef4444" stroke-width="14" opacity=".8"/><path d="M38 120c10-44 44-76 90-76s80 32 90 76" fill="none" stroke="#f59e0b" stroke-width="12" opacity=".8"/><path d="M52 120c10-32 38-58 76-58s66 26 76 58" fill="none" stroke="#22c55e" stroke-width="10" opacity=".8"/><path d="M66 120c10-20 32-40 62-40s52 20 62 40" fill="none" stroke="#3b82f6" stroke-width="8" opacity=".8"/><ellipse cx="40" cy="122" rx="24" ry="12" fill="#fff"/><ellipse cx="216" cy="122" rx="24" ry="12" fill="#fff"/>`),
  'anim-butterflies': wrap(`${butterfly(54, 66, 1.3, '#f472b6', '#38bdf8')}${butterfly(204, 78, 1.2, '#38bdf8', '#fde047')}${butterfly(70, 198, 1.1, '#fde047', '#f472b6')}${butterfly(192, 192, 1.3, '#f472b6', '#38bdf8')}${butterfly(128, 28, 0.9, '#38bdf8', '#fde047')}`),
  'interactive-wink-star': wrap(`${star(54, 64, 18, '#fde047')}${star(204, 82, 15, '#a855f7')}${star(74, 200, 16, '#fff')}${star(196, 192, 18, '#fde047')}${star(132, 30, 12, '#a855f7')}${star(30, 144, 10, '#fde047')}${star(228, 144, 10, '#a855f7')}`),
  'interactive-fireworks': wrap(`<g stroke-linecap="round" fill="none"><g stroke="#f472b6" stroke-width="4">${Array.from({ length: 12 }, (_, i) => { const a = (i * Math.PI) / 6; return `<path d="M128 78 L${128 + Math.cos(a) * 48} ${78 + Math.sin(a) * 48}"/>`; }).join('')}</g><g stroke="#22d3ee" stroke-width="3" opacity=".9">${Array.from({ length: 10 }, (_, i) => { const a = (i * Math.PI) / 5 + 0.3; return `<path d="M60 196 L${60 + Math.cos(a) * 30} ${196 + Math.sin(a) * 30}"/>`; }).join('')}</g><g stroke="#fde047" stroke-width="3" opacity=".9">${Array.from({ length: 10 }, (_, i) => { const a = (i * Math.PI) / 5; return `<path d="M204 194 L${204 + Math.cos(a) * 28} ${194 + Math.sin(a) * 28}"/>`; }).join('')}</g></g><circle cx="128" cy="78" r="7" fill="#fff"/><circle cx="60" cy="196" r="5" fill="#fff"/><circle cx="204" cy="194" r="5" fill="#fff"/>`),
};

const basePrepared = await sharp(face).resize(sizes, sizes).png().toBuffer();
const blurBase = await sharp(face).resize(sizes, sizes).blur(3.2).png().toBuffer();
const folders = {
  camera: join(root, 'assets/camera-effects'),
  mock: join(root, 'assets/effect-artwork'),
  ar: join(root, 'assets/ar-effects'),
};
for (const dir of Object.values(folders)) mkdirSync(dir, { recursive: true });

const cameraIds = ['sparkle', 'glow', 'vintage', 'blur', 'neon', 'dreamy', 'film', 'sunset', 'confetti', 'prism', 'aurora'];
const mockIds = ['glitter', 'golden-hour', 'tokyo-neon', 'soft-focus', 'vhs'];
const arIds = [
  'trending-pulse-hearts', 'trending-neon-shades', 'new-aurora-butterflies', 'new-golden-halo',
  'mask-cat', 'mask-superhero', 'animal-puppy', 'animal-bunny', 'beauty-glow', 'beauty-rose',
  'funny-big-eyes', 'funny-mustache', 'char-robot', 'char-dragon', 'neon-horns', 'neon-visor',
  'magic-stars', 'magic-portal', 'fire-breath', 'smoke-halo', 'hearts-float', 'particles-confetti',
  'bg-galaxy', 'bg-neon-frame', 'anim-rainbow', 'anim-butterflies', 'interactive-wink-star',
  'interactive-fireworks',
];

let count = 0;
for (const [folder, ids] of [[folders.camera, cameraIds], [folders.mock, mockIds], [folders.ar, arIds]]) {
  for (const id of ids) {
    const body = overlays[id];
    if (!body) throw new Error(`Missing face preview overlay for ${id}`);
    const base = id === 'blur' || id === 'soft-focus' || id === 'dreamy' ? blurBase : basePrepared;
    const png = await sharp(base)
      .composite([{ input: Buffer.from(body) }])
      .png()
      .toBuffer();
    await sharp(png).toFile(join(folder, `${id}.png`));
    count += 1;
  }
}
console.log(`Generated ${count} unique face-preview effect thumbnails.`);
