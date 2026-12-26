// Original artwork for the camera effect picker. Requires FFmpeg with librsvg.
const { execFileSync } = require('node:child_process');
const { mkdirSync, mkdtempSync, rmdirSync, unlinkSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

const art = {
  sparkle: {
    colors: ['#4110A8', '#A829EF', '#FF71D3'],
    body: `
      <path d="M35 152 64 84 128 51 192 84 222 152 128 222Z" fill="url(#gem)" stroke="#FDEBFF" stroke-width="5" stroke-linejoin="round"/>
      <path d="M64 84 128 51 192 84 172 141 128 222 84 141Z" fill="#E8C0FF" opacity=".68"/>
      <path d="M35 152 84 141 128 222Z" fill="#6828CE"/><path d="M222 152 172 141 128 222Z" fill="#FD70E9"/>
      <path d="M64 84 84 141 172 141 192 84 128 51Z" fill="#FFFFFF" opacity=".31"/>
      <path d="M29 31 36 48 53 55 36 62 29 79 22 62 5 55 22 48Z M219 35 225 48 238 54 225 60 219 73 213 60 200 54 213 48Z" fill="#FFFBD0"/>`,
  },
  glow: {
    colors: ['#A00E67', '#F04189', '#FFB45F'],
    body: `
      <circle cx="128" cy="128" r="82" fill="#FFF8A9" opacity=".14"/>
      <circle cx="128" cy="128" r="65" fill="url(#gold)" stroke="#FFF3C9" stroke-width="6"/>
      <path d="M128 24V9 M128 247v-15 M24 128H9 M247 128h-15 M55 55 44 44 M212 212l-11-11 M201 55l11-11 M44 212l11-11" stroke="#FFE9B1" stroke-width="8" stroke-linecap="round"/>
      <path d="M86 127q42-52 84 0M100 150q28 24 56 0" fill="none" stroke="#FFB479" stroke-width="7" stroke-linecap="round" opacity=".7"/>
      <circle cx="105" cy="104" r="13" fill="#FFFDF0" opacity=".65"/>`,
  },
  vintage: {
    colors: ['#6A291B', '#C3602C', '#F7BD5C'],
    body: `
      <rect x="29" y="70" width="198" height="140" rx="24" fill="#743A2F" stroke="#FFDFA4" stroke-width="6"/>
      <path d="M56 70 70 45h66l17 25" fill="#FFD39E" stroke="#FFDFA4" stroke-width="6" stroke-linejoin="round"/>
      <rect x="38" y="81" width="180" height="35" rx="9" fill="#EFBA76"/><rect x="38" y="120" width="180" height="78" rx="8" fill="#BD6852"/>
      <circle cx="130" cy="140" r="53" fill="#372943" stroke="#FFE5BE" stroke-width="7"/>
      <circle cx="130" cy="140" r="36" fill="#5D87A0"/><circle cx="130" cy="140" r="23" fill="#263D67"/>
      <circle cx="119" cy="128" r="10" fill="#DDF9FF" opacity=".85"/><rect x="181" y="89" width="24" height="14" rx="5" fill="#FFF3D8"/>`,
  },
  blur: {
    colors: ['#1044A0', '#067DE5', '#62F1F4'],
    body: `
      <path d="M7 183Q73 55 145 113T257 47" fill="none" stroke="#74F6FF" stroke-width="51" stroke-linecap="round" opacity=".32"/>
      <path d="M-10 172Q72 46 146 108T270 44" fill="none" stroke="#CDFCFF" stroke-width="17" stroke-linecap="round" opacity=".78"/>
      <path d="M140 46C118 81 91 108 91 142a49 49 0 0 0 98 0c0-34-27-61-49-96Z" fill="url(#ice)" stroke="#E7FFFF" stroke-width="6"/>
      <path d="M114 147q2 22 25 27" fill="none" stroke="#FFFFFF" stroke-width="8" stroke-linecap="round"/>
      <circle cx="48" cy="48" r="13" fill="#C6FCFF" opacity=".75"/><circle cx="214" cy="206" r="20" fill="#C6FCFF" opacity=".4"/>`,
  },
  neon: {
    colors: ['#22116A', '#8D16CC', '#02D7CB'],
    body: `
      <circle cx="128" cy="128" r="91" fill="none" stroke="#59FFF1" stroke-width="9" opacity=".8"/>
      <circle cx="128" cy="128" r="73" fill="none" stroke="#FB69F5" stroke-width="4" stroke-dasharray="13 8"/>
      <path d="M143 31 73 137h49l-12 86 79-119h-48Z" fill="#FFF576" stroke="#FFFFFF" stroke-width="7" stroke-linejoin="round"/>
      <path d="M143 43 91 126h46l-16 72 57-87h-47Z" fill="#FFB10F"/>
      <path d="M29 61 17 48M224 63l12-12M30 191l-13 11M225 192l13 12" stroke="#FFF6FF" stroke-width="6" stroke-linecap="round"/>`,
  },
  dreamy: {
    colors: ['#5432B9', '#AC5DE4', '#FFC0DF'],
    body: `
      <circle cx="134" cy="114" r="73" fill="#FFF6CE"/>
      <circle cx="160" cy="90" r="67" fill="#B36BE4"/>
      <path d="M15 199q7-28 35-28 13-30 44-25 28 4 33 30 26-8 42 23Z" fill="#FFFFFF" opacity=".88"/>
      <path d="M110 210q9-24 32-24 14-26 39-21 25 5 28 25 23-8 32 20Z" fill="#FFE6FA"/>
      <path d="M48 43 54 58 69 64 54 70 48 85 42 70 27 64 42 58ZM203 77l5 11 11 5-11 5-5 11-5-11-11-5 11-5Z" fill="#FFF9C8"/>`,
  },
  film: {
    colors: ['#4A294D', '#C27B47', '#FFCF76'],
    body: `
      <rect x="36" y="69" width="184" height="147" rx="19" fill="#4C3455" stroke="#FFE1A9" stroke-width="6"/>
      <path d="M36 112h184v82H36Z" fill="#E8A764"/><path d="M36 112h184" stroke="#FFE1A9" stroke-width="5"/>
      <path d="m36 69 177-39 9 42L45 112Z" fill="#493550" stroke="#FFE1A9" stroke-width="6" stroke-linejoin="round"/>
      <path d="m57 64 22 30M99 54l22 31M142 45l22 30M185 35l22 30" stroke="#FFE1A9" stroke-width="12"/>
      <path d="m112 126 45 26-45 27Z" fill="#FFF5E6"/>`,
  },
  sunset: {
    colors: ['#82246D', '#EC4D64', '#FFBB55'],
    body: `
      <circle cx="132" cy="111" r="61" fill="url(#gold)"/>
      <path d="M0 184 66 119l38 45 49-57 103 88v61H0Z" fill="#8B376F"/>
      <path d="m0 207 69-53 45 47 51-62 91 67v50H0Z" fill="#462B71"/>
      <path d="M17 230q53-30 110 0t112 0" fill="none" stroke="#FFBB9A" stroke-width="8" stroke-linecap="round" opacity=".75"/>
      <path d="M37 48q15-13 30 0M191 64q10-9 20 0" fill="none" stroke="#FFF0B9" stroke-width="6" stroke-linecap="round"/>`,
  },
  confetti: {
    colors: ['#075EA0', '#7A39D4', '#FF5A9B'],
    body: `
      <path d="m42 211 41-121 88 82Z" fill="#FFD04E" stroke="#FFF2B1" stroke-width="6" stroke-linejoin="round"/>
      <path d="m57 191 87-3M67 163l58 2M77 133l30 4" stroke="#F26770" stroke-width="8"/>
      <path d="M135 58q22-35 42-11t-1 35q-22 14 3 32M188 139q33-2 29 30M104 69q-9-32-36-30" fill="none" stroke="#8AFFE2" stroke-width="9" stroke-linecap="round"/>
      <circle cx="194" cy="41" r="11" fill="#FFED6D"/><circle cx="224" cy="110" r="10" fill="#FF94D7"/><circle cx="38" cy="106" r="9" fill="#FFF0A4"/>
      <path d="m160 15 11 14-13 10-11-14ZM208 77l15-8 7 14-15 8ZM31 61l15 3-4 16-15-4Z" fill="#FFF6FD"/>`,
  },
  prism: {
    colors: ['#123BBA', '#8234DB', '#F03A9F'],
    body: `
      <path d="M27 103 69 52h118l42 51-101 113Z" fill="#9BF7FF" stroke="#F7FFFF" stroke-width="6" stroke-linejoin="round"/>
      <path d="M27 103h202L128 216Z" fill="#28CBF1"/><path d="m27 103 51-1 50 114Z" fill="#6555F7"/>
      <path d="m229 103-51-1-50 114Z" fill="#E85FE6"/><path d="m78 102 22-50h56l22 50-50 114Z" fill="#FBE7FF" opacity=".8"/>
      <path d="M27 103h202M69 52l9 50M187 52l-9 50M100 52l-22 50M156 52l22 50" stroke="#FFFFFF" stroke-width="4" opacity=".85"/>
      <path d="M22 23 27 35 39 40 27 45 22 57 17 45 5 40 17 35Z" fill="#FFF7AD"/>`,
  },
  aurora: {
    colors: ['#103574', '#125A8C', '#6321A4'],
    body: `
      <path d="M-25 126Q28 15 89 91t113-5q32-41 83-36" fill="none" stroke="#53FFD0" stroke-width="54" opacity=".5"/>
      <path d="M-25 125Q28 17 89 89t113-5q32-41 83-36" fill="none" stroke="#8DFFB4" stroke-width="13" opacity=".88"/>
      <path d="M0 204 62 147l49 46 44-36 101 63v36H0Z" fill="#24315C"/>
      <path d="m0 226 72-51 52 51 51-44 81 49v25H0Z" fill="#111E3F"/>
      <path d="M39 35 44 47 56 52 44 57 39 69 34 57 22 52 34 47ZM198 118l4 9 9 4-9 4-4 9-4-9-9-4 9-4Z" fill="#F2FFF3"/>
      <circle cx="147" cy="40" r="4" fill="#FFFFFF"/><circle cx="227" cy="155" r="5" fill="#FFFFFF"/>`,
  },
};

const out = join(__dirname, '..', 'assets', 'camera-effects');
mkdirSync(out, { recursive: true });
const scratch = mkdtempSync(join(tmpdir(), 'esogram-effect-'));
try {
for (const [name, { colors, body }] of Object.entries(art)) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${colors[0]}"/><stop offset=".54" stop-color="${colors[1]}"/><stop offset="1" stop-color="${colors[2]}"/></linearGradient>
      <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#FFFAD2"/><stop offset=".55" stop-color="#FFD461"/><stop offset="1" stop-color="#FF8A48"/></linearGradient>
      <linearGradient id="gem" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#98F7FF"/><stop offset=".5" stop-color="#B37DFF"/><stop offset="1" stop-color="#FD67E4"/></linearGradient>
      <linearGradient id="ice" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#E7FFFF"/><stop offset=".45" stop-color="#65E4FF"/><stop offset="1" stop-color="#1266DE"/></linearGradient>
    </defs>
    <rect width="256" height="256" rx="50" fill="url(#bg)"/>
    <circle cx="232" cy="13" r="104" fill="#FFFFFF" opacity=".08"/>
    <circle cx="17" cy="237" r="75" fill="#170F42" opacity=".13"/>
    ${body}
    <path d="M20 62Q20 20 62 20h132" fill="none" stroke="#FFFFFF" opacity=".22" stroke-width="5" stroke-linecap="round"/>
  </svg>`;
  const input = join(scratch, `${name}.svg`);
  writeFileSync(input, svg);
  try {
    execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', input,
      '-frames:v', '1', '-threads', '1', join(out, `${name}.png`)]);
  } finally {
    unlinkSync(input);
  }
}
} finally {
  rmdirSync(scratch);
}
