/**
 * Original 256x256 artwork for the remaining mock editorial effects.
 *
 * Reuses the existing camera-effect PNGs for Reel Effects and the existing
 * funny-big-eyes AR PNG for Big Eyes. The five effects below have no existing
 * artwork, so each gets its own original composition.
 */
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'assets', 'effect-artwork');
mkdirSync(out, { recursive: true });

const art = {
  glitter: `
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#3B0F55"/><stop offset=".55" stop-color="#8B2C8F"/><stop offset="1" stop-color="#FF8FB8"/></linearGradient>
      <linearGradient id="ribbon" x1="0" y1="1" x2="1" y2="0"><stop stop-color="#FFB703"/><stop offset=".5" stop-color="#FFE66D"/><stop offset="1" stop-color="#FFF7C7"/></linearGradient>
    </defs>
    <rect width="256" height="256" fill="url(#bg)"/>
    <circle cx="198" cy="52" r="92" fill="#FFD166" opacity=".16"/>
    <path d="M-20 192C40 124 96 162 134 104S222 48 286 96" fill="none" stroke="#FFB7DA" stroke-width="42" opacity=".24" stroke-linecap="round"/>
    <path d="M-18 190C42 122 98 160 136 102S224 46 288 94" fill="none" stroke="url(#ribbon)" stroke-width="12" opacity=".9" stroke-linecap="round"/>
    <path d="M18 230C68 190 108 218 154 170S226 136 250 152" fill="none" stroke="#FFF1A8" stroke-width="3" opacity=".7" stroke-linecap="round"/>
    <g fill="#FFF6C2">
      <path d="M54 44 59 57 72 62 59 67 54 80 49 67 36 62 49 57Z"/>
      <path d="M184 34 188 44 198 48 188 52 184 62 180 52 170 48 180 44Z"/>
      <path d="M224 122 228 133 239 137 228 141 224 152 220 141 209 137 220 133Z"/>
      <path d="M36 142 40 151 49 155 40 159 36 168 32 159 23 155 32 151Z"/>
      <path d="M144 208 148 218 158 222 148 226 144 236 140 226 130 222 140 218Z"/>
    </g>
    <g fill="#FFE08A">
      <circle cx="88" cy="82" r="4"/><circle cx="154" cy="68" r="3"/><circle cx="204" cy="182" r="5"/><circle cx="72" cy="196" r="3.5"/><circle cx="112" cy="144" r="2.8"/><circle cx="176" cy="112" r="3.4"/><circle cx="24" cy="102" r="2.6"/><circle cx="238" cy="72" r="3"/><circle cx="126" cy="34" r="2.6"/><circle cx="166" cy="236" r="3.2"/>
    </g>
    <g fill="#FFFFFF" opacity=".9">
      <circle cx="68" cy="46" r="2"/><circle cx="200" cy="24" r="2.2"/><circle cx="234" cy="164" r="1.8"/><circle cx="94" cy="228" r="2"/><circle cx="140" cy="118" r="1.8"/><circle cx="46" cy="112" r="1.7"/>
    </g>
  `,
  'golden-hour': `
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#2B1B60"/><stop offset=".42" stop-color="#D95763"/><stop offset=".72" stop-color="#FFB347"/><stop offset="1" stop-color="#FFE7A3"/></linearGradient>
      <radialGradient id="sun" cx="50%" cy="50%" r="50%"><stop stop-color="#FFF9D6"/><stop offset=".55" stop-color="#FFD166"/><stop offset="1" stop-color="#FF9F43" stop-opacity=".2"/></radialGradient>
      <linearGradient id="ground" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#60345B"/><stop offset="1" stop-color="#2B1B3E"/></linearGradient>
    </defs>
    <rect width="256" height="256" fill="url(#bg)"/>
    <circle cx="128" cy="124" r="98" fill="#FFD166" opacity=".16"/>
    <circle cx="128" cy="124" r="62" fill="url(#sun)"/>
    <g stroke="#FFE8A8" stroke-linecap="round" opacity=".55">
      <path d="M128 34V16M66 56 52 42M190 56l14-14M40 124H20M236 124h-20M82 76 72 62M174 76l10-14" stroke-width="5"/>
    </g>
    <path d="M0 188 48 150l44 30 32-24 42 38 38-24 52 42v44H0Z" fill="url(#ground)" opacity=".92"/>
    <path d="M0 214c38-18 70-14 98 4s70 14 102-2 46-12 56-6v46H0Z" fill="#221433" opacity=".9"/>
    <g fill="#3B2146" opacity=".88">
      <rect x="48" y="158" width="15" height="38" rx="2"/><rect x="67" y="146" width="11" height="50" rx="2"/><rect x="83" y="168" width="19" height="28" rx="2"/>
      <rect x="164" y="154" width="14" height="42" rx="2"/><rect x="182" y="164" width="20" height="32" rx="2"/><rect x="206" y="140" width="10" height="56" rx="2"/>
    </g>
    <g fill="#FFE8A8" opacity=".85">
      <rect x="52" y="166" width="4" height="6"/><rect x="56" y="180" width="4" height="6"/><rect x="70" y="158" width="3" height="5"/><rect x="171" y="164" width="4" height="6"/><rect x="188" y="174" width="5" height="5"/><rect x="209" y="152" width="4" height="6"/>
    </g>
    <ellipse cx="128" cy="124" rx="132" ry="14" fill="#FFF1B8" opacity=".22"/>
    <circle cx="38" cy="210" r="5" fill="#FFE7A3" opacity=".65"/><circle cx="224" cy="206" r="4" fill="#FFE7A3" opacity=".6"/><circle cx="104" cy="66" r="3" fill="#FFF6D8" opacity=".8"/><circle cx="196" cy="88" r="2.6" fill="#FFF6D8" opacity=".75"/>
  `,
  'tokyo-neon': `
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#07051C"/><stop offset=".58" stop-color="#1D0B3B"/><stop offset="1" stop-color="#071B2E"/></linearGradient>
      <linearGradient id="signPink" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#FF3DBE"/><stop offset="1" stop-color="#FF8A5C"/></linearGradient>
      <linearGradient id="signCyan" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#3CF2FF"/><stop offset="1" stop-color="#6B6BFF"/></linearGradient>
    </defs>
    <rect width="256" height="256" fill="url(#bg)"/>
    <circle cx="52" cy="48" r="50" fill="#FF2D95" opacity=".18"/><circle cx="206" cy="70" r="58" fill="#22D3EE" opacity=".15"/>
    <g fill="#0B0A22">
      <rect x="8" y="92" width="46" height="132"/><rect x="64" y="58" width="40" height="166"/><rect x="112" y="82" width="44" height="142"/><rect x="166" y="46" width="42" height="178"/><rect x="214" y="104" width="38" height="120"/>
    </g>
    <g opacity=".9">
      <rect x="16" y="110" width="8" height="36" rx="2" fill="url(#signPink)"/>
      <rect x="30" y="116" width="6" height="22" rx="2" fill="url(#signCyan)"/>
      <rect x="70" y="78" width="26" height="14" rx="3" fill="url(#signCyan)"/>
      <rect x="72" y="100" width="12" height="42" rx="2" fill="url(#signPink)"/>
      <rect x="90" y="100" width="6" height="26" rx="2" fill="#FDE047"/>
      <rect x="120" y="102" width="28" height="10" rx="2" fill="url(#signPink)"/>
      <rect x="124" y="120" width="8" height="36" rx="2" fill="url(#signCyan)"/>
      <rect x="136" y="120" width="8" height="24" rx="2" fill="#FDE047"/>
      <rect x="172" y="64" width="30" height="16" rx="3" fill="url(#signPink)"/>
      <rect x="176" y="88" width="8" height="48" rx="2" fill="url(#signCyan)"/>
      <rect x="188" y="92" width="8" height="30" rx="2" fill="#FDE047"/>
      <rect x="222" y="124" width="22" height="12" rx="2" fill="url(#signPink)"/>
      <rect x="226" y="144" width="7" height="30" rx="2" fill="url(#signCyan)"/>
    </g>
    <path d="M0 214H256V256H0Z" fill="#05081A" opacity=".78"/>
    <g stroke-linecap="round" opacity=".65">
      <path d="M22 222v22M48 218v26M84 224v20M126 216v28M158 222v22M198 218v26M232 224v20" stroke="#FF2D95" stroke-width="4"/>
      <path d="M34 226v18M68 222v22M108 224v20M142 220v24M178 226v18M216 224v20" stroke="#22D3EE" stroke-width="3"/>
    </g>
    <path d="M0 202h256" stroke="#FF5FB2" stroke-width="2" opacity=".55"/>
    <g fill="#FFF6D8" opacity=".85"><circle cx="56" cy="36" r="2"/><circle cx="96" cy="26" r="1.6"/><circle cx="236" cy="38" r="2"/><circle cx="160" cy="28" r="1.5"/></g>
    <path d="M28 76 40 62l12 14M200 34l8-10 8 10M132 56l6-8 6 8" fill="none" stroke="#FDE047" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" opacity=".8"/>
  `,
  'soft-focus': `
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#F8D7E8"/><stop offset=".5" stop-color="#D9C7F7"/><stop offset="1" stop-color="#FFF1DA"/></linearGradient>
      <radialGradient id="petalA" cx="42%" cy="35%" r="70%"><stop stop-color="#FFFFFF"/><stop offset=".65" stop-color="#FFE3F0"/><stop offset="1" stop-color="#F2A9CC"/></radialGradient>
      <radialGradient id="petalB" cx="42%" cy="35%" r="70%"><stop stop-color="#FFFFFF"/><stop offset=".62" stop-color="#EFE0FF"/><stop offset="1" stop-color="#BFA5F2"/></radialGradient>
    </defs>
    <rect width="256" height="256" fill="url(#bg)"/>
    <g filter="url(#blur)"><defs><filter id="blur" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="4"/></filter></defs>
      <circle cx="44" cy="60" r="38" fill="#FFFFFF" opacity=".46"/>
      <circle cx="214" cy="54" r="54" fill="#FFDFF0" opacity=".55"/>
      <circle cx="200" cy="204" r="70" fill="#C6D9FF" opacity=".35"/>
      <circle cx="54" cy="214" r="52" fill="#FFF5C8" opacity=".55"/>
    </g>
    <g opacity=".92">
      <ellipse cx="128" cy="84" rx="42" ry="70" transform="rotate(0 128 128)" fill="url(#petalA)"/>
      <ellipse cx="128" cy="84" rx="42" ry="70" transform="rotate(60 128 128)" fill="url(#petalB)"/>
      <ellipse cx="128" cy="84" rx="42" ry="70" transform="rotate(120 128 128)" fill="url(#petalA)"/>
      <ellipse cx="128" cy="84" rx="42" ry="70" transform="rotate(180 128 128)" fill="url(#petalB)"/>
      <ellipse cx="128" cy="84" rx="42" ry="70" transform="rotate(240 128 128)" fill="url(#petalA)"/>
      <ellipse cx="128" cy="84" rx="42" ry="70" transform="rotate(300 128 128)" fill="url(#petalB)"/>
    </g>
    <circle cx="128" cy="128" r="38" fill="#FFFFFF" opacity=".45"/>
    <circle cx="128" cy="128" r="24" fill="#FFD8EA" opacity=".9"/>
    <circle cx="128" cy="128" r="13" fill="#FFF6CC"/>
    <g fill="#FFFFFF" opacity=".72">
      <circle cx="44" cy="38" r="6"/><circle cx="214" cy="114" r="7"/><circle cx="68" cy="186" r="5"/><circle cx="182" cy="222" r="8"/><circle cx="28" cy="142" r="4"/><circle cx="150" cy="30" r="4.5"/>
    </g>
    <path d="M18 86C40 60 74 58 94 76M162 180c22-22 52-20 76 4" fill="none" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" opacity=".5"/>
  `,
  vhs: `
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#071B22"/><stop offset=".55" stop-color="#123B48"/><stop offset="1" stop-color="#3A1F5C"/></linearGradient>
      <linearGradient id="frame" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#D7E8EC"/><stop offset=".5" stop-color="#7CA7B5"/><stop offset="1" stop-color="#395A68"/></linearGradient>
      <linearGradient id="screen" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#6DFBFF"/><stop offset=".35" stop-color="#B58BFF"/><stop offset=".7" stop-color="#FF7AA8"/><stop offset="1" stop-color="#FFD166"/></linearGradient>
    </defs>
    <rect width="256" height="256" fill="url(#bg)"/>
    <g stroke="#7BF4FF" stroke-width="2" opacity=".26">
      <path d="M0 34h256M0 46h256M0 70h256M0 94h256M0 118h256M0 142h256M0 166h256M0 190h256M0 214h256M0 238h256"/>
    </g>
    <rect x="28" y="56" width="200" height="154" rx="22" fill="url(#frame)" stroke="#E8FBFF" stroke-width="5"/>
    <rect x="46" y="76" width="164" height="102" rx="15" fill="#08141C" stroke="#244B59" stroke-width="5"/>
    <rect x="54" y="84" width="148" height="86" rx="9" fill="url(#screen)" opacity=".86"/>
    <g fill="#092029" opacity=".55">
      <rect x="54" y="84" width="18" height="86"/><rect x="90" y="84" width="10" height="86"/><rect x="126" y="84" width="16" height="86"/><rect x="166" y="84" width="12" height="86"/><rect x="190" y="84" width="12" height="86"/>
    </g>
    <path d="M54 100h148M54 118h148M54 140h148M54 158h148" stroke="#FFFFFF" stroke-width="2" opacity=".35"/>
    <path d="M106 112 148 127 106 144Z" fill="#FFF8E7" stroke="#0A1B22" stroke-width="3" stroke-linejoin="round"/>
    <circle cx="188" cy="188" r="6" fill="#FF4D6D"/>
    <circle cx="170" cy="188" r="4" fill="#FDE047"/>
    <rect x="52" y="188" width="82" height="8" rx="4" fill="#22414D"/>
    <rect x="62" y="216" width="132" height="22" rx="7" fill="#1C3440" stroke="#7CA7B5" stroke-width="3"/>
    <circle cx="88" cy="227" r="5" fill="#071B22" stroke="#D7E8EC" stroke-width="2"/>
    <circle cx="168" cy="227" r="5" fill="#071B22" stroke="#D7E8EC" stroke-width="2"/>
    <path d="M0 64h42M118 182h50M0 196h30M220 104h36" stroke="#FFF8E7" stroke-width="4" opacity=".55"/>
    <path d="M24 24h44v16H24ZM190 28h42v12h-42Z" fill="#FF7AA8" opacity=".7"/>
  `,
};

for (const [name, body] of Object.entries(art)) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">${body}</svg>`;
  await sharp(Buffer.from(svg)).png().toFile(join(out, `${name}.png`));
}
console.log(`Generated ${Object.keys(art).length} effect artwork PNGs in assets/effect-artwork.`);
