/**
 * Original 256x256 vector artwork for each of the 28 AR effects.
 *
 * This is the single source for the API/SVG thumbnail, the seeded PNG and the
 * local app thumbnails. Every effect has its own composition, props and
 * background so no two cards look alike.
 */

const P = (value) => Math.round(value * 100) / 100;

function heart(x, y, scale, fill, opacity = 1, rotate = 0, stroke = 'none', strokeWidth = 0) {
  return `<path d="M0 7C-6 1-13-1-13-7c0-5 5-8 9-5 2 1 3 3 4 5 1-2 2-4 4-5 4-3 9 0 9 5 0 6-7 8-13 14Z" transform="translate(${P(x)} ${P(y)}) rotate(${P(rotate)}) scale(${P(scale)})" fill="${fill}" opacity="${opacity}" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round"/>`;
}

function star(x, y, scale, fill, opacity = 1, rotate = 0, stroke = 'none', strokeWidth = 0) {
  return `<path d="M0-11 3.2-3.4 11.5-3 5.2 2.4 7.2 10.8 0 6.5-7.2 10.8-5.2 2.4-11.5-3-3.2-3.4Z" transform="translate(${P(x)} ${P(y)}) rotate(${P(rotate)}) scale(${P(scale)})" fill="${fill}" opacity="${opacity}" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round"/>`;
}

function sparkle(x, y, scale, fill, opacity = 1, rotate = 0) {
  return `<path d="M0-11Q1.6-1.6 11 0 1.6 1.6 0 11-1.6 1.6-11 0-1.6-1.6 0-11Z" transform="translate(${P(x)} ${P(y)}) rotate(${P(rotate)}) scale(${P(scale)})" fill="${fill}" opacity="${opacity}"/>`;
}

function butterfly(x, y, scale, rotate, wingA, wingB, body) {
  return `<g transform="translate(${P(x)} ${P(y)}) rotate(${P(rotate)}) scale(${P(scale)})">
    <path d="M0 0C-8-17-27-23-29-10-31 0-15 8 0 4Z" fill="${wingA}" stroke="${body}" stroke-width="1.4" stroke-linejoin="round"/>
    <path d="M0 0C8-17 27-23 29-10 31 0 15 8 0 4Z" fill="${wingB}" stroke="${body}" stroke-width="1.4" stroke-linejoin="round"/>
    <path d="M0 5C-10 2-21 8-17 17-13 23-5 15 0 9Z" fill="${wingA}" opacity=".88" stroke="${body}" stroke-width="1.2"/>
    <path d="M0 5C10 2 21 8 17 17 13 23 5 15 0 9Z" fill="${wingB}" opacity=".88" stroke="${body}" stroke-width="1.2"/>
    <circle cx="-12" cy="-8" r="3.4" fill="#fff" opacity=".55"/><circle cx="12" cy="-8" r="3.4" fill="#fff" opacity=".55"/>
    <ellipse cx="0" cy="3" rx="2.4" ry="8.5" fill="${body}"/>
    <path d="M-2-5Q-7-13-12-13M2-5Q7-13 12-13" fill="none" stroke="${body}" stroke-width="1.5" stroke-linecap="round"/>
  </g>`;
}

function cloud(x, y, scale, fill, opacity = 1) {
  return `<g transform="translate(${P(x)} ${P(y)}) scale(${P(scale)})" fill="${fill}" opacity="${opacity}">
    <ellipse cx="0" cy="0" rx="30" ry="17"/><circle cx="-19" cy="-9" r="14"/><circle cx="4" cy="-15" r="18"/><circle cx="23" cy="-6" r="13"/>
  </g>`;
}

function face({
  cx = 128, cy = 132, r = 40, rot = 0, skin = '#F3C6A4', hair = '#2A1B18', shirt = '#F7F7FA',
  hairStyle = 'short', eyes = 'open', mouth = 'smile', lip = '#B45454', pupil = '#2A1A16', brows = true,
  cheeks = false, eyeLine = '#F3C6A4', look = 0,
}) {
  const shade = '#D99672';
  let backHair = '';
  if (hairStyle === 'long') {
    backHair = `<path d="M${-r * 1.06} ${-r * 0.15}C${-r * 1.28} ${r * 0.75}-${r * 1.18} ${r * 1.42}-${r * 0.92} ${r * 1.62}L${r * 0.92} ${r * 1.62}C${r * 1.18} ${r * 1.42} ${r * 1.28} ${r * 0.75} ${r * 1.06} ${-r * 0.15}Z" fill="${hair}"/>`;
  } else if (hairStyle === 'bun') {
    backHair = `<circle cx="0" cy="${-r * 1.12}" r="${r * 0.42}" fill="${hair}"/>`;
  }
  const cap = `<path d="M${-r * 0.84} ${-r * 0.12}C${-r * 0.9} ${-r * 0.86}-${r * 0.36} ${-r * 1.13} 0 ${-r * 1.1}C${r * 0.44} ${-r * 1.12} ${r * 0.9} ${-r * 0.82} ${r * 0.84} ${-r * 0.1}C${r * 0.56} ${-r * 0.54} ${r * 0.3} ${-r * 0.68} 0 ${-r * 0.68}C${-r * 0.34} ${-r * 0.68}-${r * 0.6}-${r * 0.5}-${r * 0.84} ${-r * 0.12}Z" fill="${hair}"/>`;
  const browsPath = brows ? `<path d="M${-r * 0.46} ${-r * 0.3}Q${-r * 0.3} ${-r * 0.4} ${-r * 0.14} ${-r * 0.31}M${r * 0.14} ${-r * 0.31}Q${r * 0.3} ${-r * 0.4} ${r * 0.46} ${-r * 0.3}" fill="none" stroke="${hair}" stroke-width="${Math.max(2, r * 0.07)}" stroke-linecap="round"/>` : '';
  let eyeShapes = '';
  if (eyes === 'open') {
    eyeShapes = `<ellipse cx="${-r * 0.3}" cy="${-r * 0.08}" rx="${r * 0.17}" ry="${r * 0.115}" fill="#fff"/><ellipse cx="${r * 0.3}" cy="${-r * 0.08}" rx="${r * 0.17}" ry="${r * 0.115}" fill="#fff"/><circle cx="${-r * 0.3 + look}" cy="${-r * 0.08}" r="${r * 0.075}" fill="${pupil}"/><circle cx="${r * 0.3 + look}" cy="${-r * 0.08}" r="${r * 0.075}" fill="${pupil}"/><circle cx="${-r * 0.33 + look}" cy="${-r * 0.12}" r="${r * 0.024}" fill="#fff"/><circle cx="${r * 0.27 + look}" cy="${-r * 0.12}" r="${r * 0.024}" fill="#fff"/>`;
  } else if (eyes === 'wink') {
    eyeShapes = `<ellipse cx="${-r * 0.3}" cy="${-r * 0.08}" rx="${r * 0.16}" ry="${r * 0.11}" fill="#fff"/><circle cx="${-r * 0.3 + look}" cy="${-r * 0.08}" r="${r * 0.07}" fill="${pupil}"/><path d="M${r * 0.16} ${-r * 0.08}Q${r * 0.3} ${-r * 0.2} ${r * 0.44} ${-r * 0.08}" fill="none" stroke="${pupil}" stroke-width="${Math.max(2, r * 0.07)}" stroke-linecap="round"/>`;
  } else if (eyes === 'closed') {
    eyeShapes = `<path d="M${-r * 0.46} ${-r * 0.08}Q${-r * 0.3} ${-r * 0.19} ${-r * 0.14} ${-r * 0.08}M${r * 0.14} ${-r * 0.08}Q${r * 0.3} ${-r * 0.19} ${r * 0.46} ${-r * 0.08}" fill="none" stroke="${pupil}" stroke-width="${Math.max(2, r * 0.07)}" stroke-linecap="round"/>`;
  } else if (eyes === 'cat') {
    eyeShapes = `<path d="M${-r * 0.48} ${-r * 0.04}Q${-r * 0.3} ${-r * 0.24} ${-r * 0.12} ${-r * 0.04}Q${-r * 0.3} ${r * 0.08} ${-r * 0.48} ${-r * 0.04}Z" fill="#C6F36A"/><ellipse cx="${-r * 0.3}" cy="${-r * 0.04}" rx="${r * 0.035}" ry="${r * 0.1}" fill="#1D2A12"/><path d="M${r * 0.12} ${-r * 0.04}Q${r * 0.3} ${-r * 0.24} ${r * 0.48} ${-r * 0.04}Q${r * 0.3} ${r * 0.08} ${r * 0.12} ${-r * 0.04}Z" fill="#C6F36A"/><ellipse cx="${r * 0.3}" cy="${-r * 0.04}" rx="${r * 0.035}" ry="${r * 0.1}" fill="#1D2A12"/>`;
  }
  let mouthShape = '';
  if (mouth === 'smile') {
    mouthShape = `<path d="M${-r * 0.23} ${r * 0.4}Q0 ${r * 0.62} ${r * 0.23} ${r * 0.4}" fill="none" stroke="${lip}" stroke-width="${Math.max(2.4, r * 0.075)}" stroke-linecap="round"/>`;
  } else if (mouth === 'grin') {
    mouthShape = `<path d="M${-r * 0.28} ${r * 0.36}Q0 ${r * 0.68} ${r * 0.28} ${r * 0.36}Z" fill="#fff" stroke="${lip}" stroke-width="${Math.max(2, r * 0.055)}" stroke-linejoin="round"/><path d="M${-r * 0.2} ${r * 0.42}L${r * 0.2} ${r * 0.42}" stroke="${lip}" stroke-width="${Math.max(1.4, r * 0.03)}"/>`;
  } else if (mouth === 'open') {
    mouthShape = `<ellipse cx="0" cy="${r * 0.43}" rx="${r * 0.16}" ry="${r * 0.2}" fill="#672332"/><ellipse cx="0" cy="${r * 0.38}" rx="${r * 0.13}" ry="${r * 0.08}" fill="#fff" opacity=".9"/>`;
  } else if (mouth === 'o') {
    mouthShape = `<circle cx="0" cy="${r * 0.44}" r="${r * 0.16}" fill="#672332" stroke="${lip}" stroke-width="${Math.max(2, r * 0.055)}"/>`;
  } else if (mouth === 'cat') {
    mouthShape = `<path d="M${-r * 0.16} ${r * 0.4}Q${-r * 0.08} ${r * 0.48} 0 ${r * 0.4}Q${r * 0.08} ${r * 0.48} ${r * 0.16} ${r * 0.4}" fill="none" stroke="${lip}" stroke-width="${Math.max(2, r * 0.06)}" stroke-linecap="round"/>`;
  }
  const blush = cheeks
    ? `<ellipse cx="${-r * 0.48}" cy="${r * 0.26}" rx="${r * 0.19}" ry="${r * 0.12}" fill="#F47D93" opacity=".45"/><ellipse cx="${r * 0.48}" cy="${r * 0.26}" rx="${r * 0.19}" ry="${r * 0.12}" fill="#F47D93" opacity=".45"/>`
    : '';
  return `<g transform="translate(${cx} ${cy}) rotate(${rot})">
    ${backHair}
    <path d="M${-r * 1.55} ${r * 2.15}Q${-r * 1.5} ${r * 1.02}-${r * 0.5} ${r * 0.9}L${r * 0.5} ${r * 0.9}Q${r * 1.5} ${r * 1.02} ${r * 1.55} ${r * 2.15}Z" fill="${shirt}"/>
    <rect x="${-r * 0.25}" y="${r * 0.62}" width="${r * 0.5}" height="${r * 0.42}" rx="${r * 0.18}" fill="${shade}"/>
    <ellipse cx="${-r * 0.82}" cy="${r * 0.02}" rx="${r * 0.15}" ry="${r * 0.22}" fill="${skin}"/>
    <ellipse cx="${r * 0.82}" cy="${r * 0.02}" rx="${r * 0.15}" ry="${r * 0.22}" fill="${skin}"/>
    <ellipse cx="0" cy="0" rx="${r * 0.78}" ry="${r}" fill="${skin}"/>
    ${cap}
    ${browsPath}
    ${eyeShapes}
    <path d="M0 ${r * 0.13}Q${-r * 0.06} ${r * 0.28} ${r * 0.1} ${r * 0.29}" fill="none" stroke="${shade}" stroke-width="${Math.max(1.8, r * 0.055)}" stroke-linecap="round"/>
    ${blush}
    ${mouthShape}
  </g>`;
}

function wrap(effect, stops, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${stops[0]}"/><stop offset=".55" stop-color="${stops[1]}"/><stop offset="1" stop-color="${stops[2]}"/></linearGradient>
    <radialGradient id="halo" cx="50%" cy="42%" r="58%"><stop stop-color="#fff" stop-opacity=".45"/><stop offset=".55" stop-color="#fff" stop-opacity=".1"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
    <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#FFFBD6"/><stop offset=".5" stop-color="#FFD25E"/><stop offset="1" stop-color="#F08B2B"/></linearGradient>
    <linearGradient id="flame" x1="0" y1="1" x2="1" y2="0"><stop stop-color="#FF3D2E"/><stop offset=".5" stop-color="#FF9D2E"/><stop offset="1" stop-color="#FFF27A"/></linearGradient>
    <linearGradient id="rainbow" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#FF5E6C"/><stop offset=".22" stop-color="#FFB44A"/><stop offset=".45" stop-color="#FFEB6B"/><stop offset=".67" stop-color="#5EDB8B"/><stop offset=".86" stop-color="#4CA9FF"/><stop offset="1" stop-color="#A56BFF"/></linearGradient>
    <linearGradient id="metal" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#EAF9FF"/><stop offset=".45" stop-color="#8BD7F0"/><stop offset="1" stop-color="#27618C"/></linearGradient>
    <linearGradient id="glass" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#9CFFF7" stop-opacity=".92"/><stop offset="1" stop-color="#7C3BFF" stop-opacity=".92"/></linearGradient>
    <linearGradient id="nebula" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#2B1B7A"/><stop offset=".45" stop-color="#8A43E8"/><stop offset="1" stop-color="#1CCFE8"/></linearGradient>
    <linearGradient id="smoke" x1="0" y1="1" x2="1" y2="0"><stop stop-color="#E7EDF4" stop-opacity=".25"/><stop offset=".5" stop-color="#F3F7FB" stop-opacity=".85"/><stop offset="1" stop-color="#B6C3D2" stop-opacity=".15"/></linearGradient>
  </defs>
  <rect width="256" height="256" fill="url(#${effect.id === 'bg-galaxy' ? 'nebula' : 'bg'})"/>
  <circle cx="222" cy="26" r="108" fill="#fff" opacity=".08"/>
  <circle cx="18" cy="236" r="86" fill="#000" opacity=".14"/>
  ${body}
  </svg>`;
}

const ART = {
  'trending-pulse-hearts': (e) => wrap(e, ['#8F0B33', '#FF3D75', '#FFB6C9'], `
    <circle cx="128" cy="124" r="98" fill="none" stroke="#FFB3C8" stroke-width="3" opacity=".35"/>
    <circle cx="128" cy="124" r="118" fill="none" stroke="#FF7AA8" stroke-width="2" opacity=".24"/>
    ${heart(42, 52, 0.95, '#FF4B78', 1, -18, '#FFE3EC', 1.5)}
    ${heart(212, 74, 1.15, '#FF759D', 1, 16, '#FFE3EC', 1.5)}
    ${heart(54, 192, 1.35, '#FF2D55', 1, 12, '#FFDCE8', 1.8)}
    ${heart(208, 188, 1.05, '#FF648C', 1, -14, '#FFE3EC', 1.5)}
    ${heart(128, 30, 0.72, '#FFF0F5', 0.95, 0)}
    ${heart(92, 221, 0.62, '#FFC6D8', 0.95, -8)}
    ${heart(166, 224, 0.56, '#FF9CB8', 0.95, 10)}
    ${heart(23, 118, 0.46, '#FFC6D8', 0.9, -20)}
    ${heart(236, 130, 0.5, '#FFF0F5', 0.9, 18)}
    <circle cx="128" cy="120" r="70" fill="url(#halo)"/>
    ${face({ cx: 128, cy: 126, r: 42, hair: '#3A1622', shirt: '#FFF0F4', hairStyle: 'long', cheeks: true, lip: '#C22F58' })}
    ${heart(186, 152, 0.7, '#FF2D55', 1, 14, '#FFE3EC', 1.2)}
    ${sparkle(72, 98, 0.55, '#FFF5F8', 0.95)}
  `),

  'trending-neon-shades': (e) => wrap(e, ['#050816', '#151A3A', '#2B0E45'], `
    <path d="M0 208H256M0 186H256M32 186 120 96M224 186 136 96" stroke="#00E5FF" stroke-width="1.4" opacity=".28"/>
    <rect x="26" y="24" width="204" height="208" rx="26" fill="none" stroke="#FF2DF7" stroke-width="3" opacity=".55"/>
    <circle cx="128" cy="125" r="98" fill="#00E5FF" opacity=".1"/>
    ${face({ cx: 128, cy: 132, r: 44, hair: '#151528', shirt: '#141B2F', hairStyle: 'short', eyes: 'none', mouth: 'smile', lip: '#B45470' })}
    <path d="M68 112 94 102 113 107 128 115 143 107 162 102 188 112 181 146 154 153 136 144 128 135 120 144 102 153 75 146Z" fill="#0B1024" stroke="#00E5FF" stroke-width="5" stroke-linejoin="round"/>
    <path d="M76 116 108 109 128 119 148 109 180 116 175 140 153 145 137 137 128 129 119 137 103 145 81 140Z" fill="url(#glass)" opacity=".92"/>
    <path d="M82 119 118 113" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".8"/>
    <path d="M146 113 176 119" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".55"/>
    <path d="M94 150 190 130" stroke="#FF2DF7" stroke-width="8" opacity=".45"/>
    ${sparkle(54, 65, 0.65, '#00E5FF', 0.95)}
    ${sparkle(206, 58, 0.55, '#FF2DF7', 0.95)}
  `),

  'new-aurora-butterflies': (e) => wrap(e, ['#170B42', '#4A1D8C', '#0B7C78'], `
    <path d="M-28 88Q34 12 88 70T170 56Q210 16 284 48" fill="none" stroke="#36E6C4" stroke-width="46" opacity=".32"/>
    <path d="M-28 86Q34 10 88 68T170 54Q210 14 284 46" fill="none" stroke="#A4FF9E" stroke-width="11" opacity=".75"/>
    <path d="M-18 138Q44 76 92 118T174 102Q220 70 276 96" fill="none" stroke="#D46BFF" stroke-width="34" opacity=".26"/>
    <path d="M-18 137Q44 75 92 117T174 101Q220 69 276 95" fill="none" stroke="#F0ABFC" stroke-width="8" opacity=".72"/>
    ${star(44, 32, 0.42, '#fff', 0.9)}${star(212, 28, 0.35, '#fff', 0.8)}${star(236, 112, 0.3, '#FDE68A', 0.85)}
    ${butterfly(66, 100, 0.8, -22, '#F0ABFC', '#22D3EE', '#2F1660')}
    ${butterfly(194, 108, 0.9, 18, '#FDE68A', '#F0ABFC', '#2F1660')}
    ${butterfly(116, 58, 0.55, 8, '#22D3EE', '#A4FF9E', '#2F1660')}
    ${face({ cx: 128, cy: 168, r: 41, skin: '#EBC0A4', hair: '#241535', shirt: '#ECD9FF', hairStyle: 'bun', eyes: 'closed', mouth: 'smile', lip: '#C36788' })}
    <path d="M84 140Q68 150 70 168M172 140Q188 150 186 168" fill="none" stroke="#F0ABFC" stroke-width="3" stroke-linecap="round" opacity=".8"/>
    ${sparkle(206, 194, 0.55, '#A4FF9E', 0.9)}${sparkle(44, 198, 0.5, '#F0ABFC', 0.85)}
  `),

  'new-golden-halo': (e) => wrap(e, ['#203A6C', '#5D5FA6', '#F3C26B'], `
    <circle cx="128" cy="76" r="78" fill="url(#halo)"/>
    <ellipse cx="128" cy="64" rx="52" ry="15" fill="none" stroke="url(#gold)" stroke-width="10"/>
    <ellipse cx="128" cy="64" rx="52" ry="15" fill="none" stroke="#FFF9D8" stroke-width="3" opacity=".9"/>
    <path d="M128 34V18M82 40 72 28M174 40 184 28M62 66H46M194 66H210" stroke="#FFE29A" stroke-width="4" stroke-linecap="round" opacity=".85"/>
    ${star(52, 116, 0.42, '#FFF2B2', 0.9)}${star(204, 122, 0.36, '#FFF2B2', 0.85)}${sparkle(90, 98, 0.48, '#FFFAD6', 0.9)}${sparkle(168, 104, 0.42, '#FFFAD6', 0.9)}
    ${face({ cx: 128, cy: 162, r: 43, skin: '#F0C19C', hair: '#3A271B', shirt: '#F8F1E4', hairStyle: 'long', eyes: 'closed', mouth: 'smile', lip: '#B46854', cheeks: true })}
    <path d="M80 116Q66 94 84 78M176 116Q190 94 172 78" fill="none" stroke="#FFE8A8" stroke-width="3" stroke-linecap="round" opacity=".72"/>
    <circle cx="76" cy="214" r="4" fill="#FFF2B2" opacity=".8"/><circle cx="188" cy="204" r="3" fill="#FFF2B2" opacity=".8"/>
  `),

  'mask-cat': (e) => wrap(e, ['#2D3444', '#6B4B66', '#F6A7C9'], `
    <path d="M0 214Q48 166 128 164T256 214V256H0Z" fill="#1C2230" opacity=".45"/>
    <path d="M82 86 66 32 116 62Z" fill="#3E4659" stroke="#F9A8D4" stroke-width="4" stroke-linejoin="round"/>
    <path d="M174 86 190 32 140 62Z" fill="#3E4659" stroke="#F9A8D4" stroke-width="4" stroke-linejoin="round"/>
    <path d="M84 70 76 46 100 60Z" fill="#F9A8D4"/><path d="M172 70 180 46 156 60Z" fill="#F9A8D4"/>
    ${face({ cx: 128, cy: 134, r: 44, skin: '#F1C3A3', hair: '#2F3542', shirt: '#3A4152', hairStyle: 'short', eyes: 'cat', mouth: 'cat', lip: '#8A4E5D', brows: false })}
    <path d="M118 146Q128 138 138 146Q134 158 128 158 122 158 118 146Z" fill="#F9A8D4" stroke="#7B3E50" stroke-width="2"/>
    <path d="M110 156 50 144M110 164 52 174M146 156 206 144M146 164 204 174" stroke="#FFF0F7" stroke-width="3" stroke-linecap="round"/>
    <circle cx="54" cy="58" r="9" fill="#F9A8D4" opacity=".55"/><circle cx="206" cy="70" r="7" fill="#F9A8D4" opacity=".55"/>
  `),

  'mask-superhero': (e) => wrap(e, ['#132A6E', '#2360D8', '#F7C53C'], `
    <path d="M128 128 14 26 42 128 14 230 128 128 256 26 214 128 256 230Z" fill="#FACC15" opacity=".22"/>
    <path d="M128 128 28 12 68 104 128 56 188 104 228 12Z" fill="#DC2626" opacity=".65"/>
    ${face({ cx: 128, cy: 132, r: 44, skin: '#F0BE99', hair: '#1B1E2E', shirt: '#1E4AC0', hairStyle: 'short', eyes: 'none', mouth: 'grin', lip: '#9B3434' })}
    <path d="M64 104Q102 82 128 108 154 82 192 104L184 140Q160 154 138 136L128 124 118 136Q96 154 72 140Z" fill="#1D4ED8" stroke="#FDE047" stroke-width="4" stroke-linejoin="round"/>
    <path d="M82 111Q100 100 116 114 102 128 86 122ZM140 114Q156 100 174 111 170 122 154 128Z" fill="#fff"/>
    <ellipse cx="100" cy="116" rx="5.5" ry="7" fill="#172554"/><ellipse cx="156" cy="116" rx="5.5" ry="7" fill="#172554"/>
    <path d="M124 108 128 124 132 108Z" fill="#FDE047"/>
    ${star(46, 62, 0.55, '#FDE047', 1)}${star(208, 185, 0.45, '#FDE047', 1)}${sparkle(206, 62, 0.7, '#fff', 0.9)}
    <path d="M40 202 54 176 66 202 44 214Z" fill="#DC2626"/>
  `),

  'animal-puppy': (e) => wrap(e, ['#6B3B1D', '#C78043', '#F9DFB6'], `
    <circle cx="212" cy="48" r="34" fill="#FDE68A" opacity=".35"/>
    ${face({ cx: 128, cy: 132, r: 43, skin: '#F1C39B', hair: '#8A4B20', shirt: '#FEF3C7', hairStyle: 'short', eyes: 'open', mouth: 'open', lip: '#8F4A38', brows: false })}
    <path d="M84 94C52 82 32 118 44 157 52 183 78 178 88 144Z" fill="#9A5424" stroke="#5B2E12" stroke-width="4" stroke-linejoin="round"/>
    <path d="M172 94C204 82 224 118 212 157 204 183 178 178 168 144Z" fill="#9A5424" stroke="#5B2E12" stroke-width="4" stroke-linejoin="round"/>
    <ellipse cx="128" cy="150" rx="24" ry="19" fill="#FCE7C8" opacity=".92"/>
    <ellipse cx="128" cy="142" rx="11" ry="8" fill="#3A2118"/><path d="M120 140Q128 134 136 140" fill="none" stroke="#fff" stroke-width="2" opacity=".5"/>
    <path d="M121 165Q128 168 135 165L131 190Q128 198 125 190Z" fill="#FB7185" stroke="#B83E55" stroke-width="2"/>
    <path d="M92 156 70 150M92 164 68 168M164 156 186 150M164 164 188 168" stroke="#5B2E12" stroke-width="2.5" stroke-linecap="round" opacity=".7"/>
    <circle cx="108" cy="112" r="8" fill="#8A4B20" opacity=".5"/>
    <g transform="translate(211 205) scale(.9)">${heart(0, 0, 1, '#FB7185', 0.95, 12)}</g>
    ${sparkle(46, 54, 0.55, '#FFF3D6', 0.9)}
  `),

  'animal-bunny': (e) => wrap(e, ['#C7B8F2', '#F4C6DF', '#FFF4E6'], `
    <circle cx="128" cy="142" r="106" fill="#fff" opacity=".18"/>
    ${face({ cx: 128, cy: 156, r: 40, skin: '#F4C6A6', hair: '#E9D9C5', shirt: '#F9F0FF', hairStyle: 'short', eyes: 'open', mouth: 'smile', lip: '#C0637E', brows: false, cheeks: true })}
    <path d="M100 104C82 64 80 22 98 18 120 16 124 66 120 108Z" fill="#F8F4FF" stroke="#BFA7E0" stroke-width="4" stroke-linejoin="round"/>
    <path d="M156 104C174 64 176 22 158 18 136 16 132 66 136 108Z" fill="#F8F4FF" stroke="#BFA7E0" stroke-width="4" stroke-linejoin="round"/>
    <path d="M103 94C93 66 93 40 101 36 111 36 113 68 111 96Z" fill="#F9A8D4"/>
    <path d="M153 94C163 66 163 40 155 36 145 36 143 68 145 96Z" fill="#F9A8D4"/>
    <ellipse cx="128" cy="158" rx="16" ry="11" fill="#F8F4FF" opacity=".95"/>
    <path d="M120 154Q128 148 136 154 132 162 128 162 124 162 120 154Z" fill="#F472B6"/>
    <path d="M119 170Q128 175 137 170" fill="none" stroke="#B85C77" stroke-width="2.5" stroke-linecap="round"/>
    <rect x="121" y="172" width="6" height="8" rx="2" fill="#fff" stroke="#D7B6C4" stroke-width="1"/><rect x="129" y="172" width="6" height="8" rx="2" fill="#fff" stroke="#D7B6C4" stroke-width="1"/>
    ${sparkle(44, 70, 0.55, '#fff', 0.9)}${sparkle(212, 88, 0.48, '#fff', 0.9)}${star(216, 190, 0.35, '#FDE68A', 0.9)}
  `),

  'beauty-glow': (e) => wrap(e, ['#E8A8BE', '#F9D7D0', '#FFF6DF'], `
    <circle cx="128" cy="124" r="106" fill="url(#halo)"/>
    <circle cx="128" cy="124" r="86" fill="none" stroke="#fff" stroke-width="3" opacity=".45"/>
    <circle cx="128" cy="124" r="72" fill="none" stroke="#FFF7E0" stroke-width="2" opacity=".5"/>
    ${sparkle(44, 56, 0.7, '#fff', 0.95)}${sparkle(214, 72, 0.62, '#FFF7C7', 0.95)}${sparkle(54, 196, 0.55, '#fff', 0.9)}${sparkle(204, 192, 0.68, '#fff', 0.95)}
    ${star(190, 122, 0.38, '#FFF9DA', 0.9)}${star(72, 128, 0.32, '#FFF9DA', 0.85)}
    ${face({ cx: 128, cy: 134, r: 43, skin: '#F7CDB0', hair: '#6B4535', shirt: '#FFF3E4', hairStyle: 'long', eyes: 'closed', mouth: 'smile', lip: '#C77A7A', cheeks: true })}
    <path d="M78 120Q64 146 76 176M178 120Q192 146 180 176" fill="none" stroke="#FFF9E8" stroke-width="4" stroke-linecap="round" opacity=".8"/>
    <circle cx="104" cy="145" r="8" fill="#fff" opacity=".4"/><circle cx="152" cy="145" r="8" fill="#fff" opacity=".4"/>
  `),

  'beauty-rose': (e) => wrap(e, ['#8E2148', '#E25C80', '#FFD1D8'], `
    <path d="M-10 226Q42 154 112 188T268 176V266H-10Z" fill="#7A1B39" opacity=".4"/>
    ${face({ cx: 122, cy: 132, r: 43, rot: -5, skin: '#F6C8AE', hair: '#4A2028', shirt: '#FFE4E8', hairStyle: 'long', eyes: 'open', mouth: 'smile', lip: '#B91C4A', cheeks: true })}
    <circle cx="96" cy="148" r="13" fill="#FB7185" opacity=".55"/><circle cx="150" cy="144" r="13" fill="#FB7185" opacity=".55"/>
    <ellipse cx="122" cy="160" rx="11" ry="6" fill="#C22D58"/>
    <g transform="translate(198 186)">
      <circle cx="0" cy="0" r="27" fill="#BE123C" opacity=".9"/>
      <path d="M-17 0Q-8-20 6-15 22-10 16 7 12 22-5 18-20 15-17 0Z" fill="#FB7185"/>
      <path d="M-9 1Q-2-11 8-6 16-1 9 9 2 15-6 11-13 7-9 1Z" fill="#FFE4E6"/>
      <path d="M-4 2Q0-4 4-1 8 2 4 7 0 10-4 6-7 4-4 2Z" fill="#E11D48"/>
    </g>
    <path d="M42 76Q60 48 78 66 64 78 48 90Z" fill="#FFB3C1" opacity=".9" transform="rotate(-18 60 72)"/>
    <path d="M190 60Q212 34 228 58 210 72 194 80Z" fill="#FF8FA3" opacity=".85" transform="rotate(16 208 62)"/>
    <path d="M56 182Q78 158 94 180 76 194 58 200Z" fill="#FFC2CC" opacity=".8" transform="rotate(-12 74 184)"/>
    ${sparkle(216, 116, 0.45, '#FFE4E6', 0.9)}
  `),

  'funny-big-eyes': (e) => wrap(e, ['#197A4B', '#55C76A', '#EAF77B'], `
    <circle cx="48" cy="52" r="22" fill="#fff" opacity=".14"/><circle cx="212" cy="74" r="14" fill="#fff" opacity=".16"/><circle cx="206" cy="206" r="28" fill="#0B4D2E" opacity=".25"/>
    ${face({ cx: 128, cy: 134, r: 43, skin: '#F1C39F', hair: '#3B2A1D', shirt: '#22C55E', hairStyle: 'short', eyes: 'none', mouth: 'o', lip: '#A9483E', brows: false })}
    <circle cx="96" cy="120" r="34" fill="#fff" stroke="#1F2937" stroke-width="5"/>
    <circle cx="160" cy="122" r="29" fill="#fff" stroke="#1F2937" stroke-width="5"/>
    <circle cx="108" cy="128" r="13" fill="#111827"/><circle cx="150" cy="129" r="11" fill="#111827"/>
    <circle cx="103" cy="123" r="4.5" fill="#fff"/><circle cx="146" cy="124" r="3.8" fill="#fff"/>
    <path d="M74 78Q94 64 116 76M140 78Q160 64 182 80" fill="none" stroke="#3B2A1D" stroke-width="5" stroke-linecap="round"/>
    <path d="M118 176Q128 188 138 176" fill="none" stroke="#A9483E" stroke-width="4" stroke-linecap="round"/>
    ${sparkle(46, 188, 0.5, '#fff', 0.85)}${sparkle(210, 44, 0.55, '#fff', 0.85)}
  `),

  'funny-mustache': (e) => wrap(e, ['#3E2E26', '#9A7659', '#F5E3C8'], `
    <rect x="16" y="16" width="224" height="224" rx="24" fill="none" stroke="#F5E3C8" stroke-width="3" opacity=".35"/>
    ${face({ cx: 128, cy: 128, r: 43, skin: '#F0C4A2', hair: '#2B1B16', shirt: '#7C5A44', hairStyle: 'short', eyes: 'open', mouth: 'smile', lip: '#8C4C46', brows: true })}
    <path d="M126 146C106 128 80 138 66 160 86 154 106 154 122 164 106 180 88 190 66 186 88 204 120 192 128 168 136 192 168 204 190 186 168 190 150 180 134 164 150 154 170 154 190 160 176 138 150 128 130 146Z" fill="#17110F" stroke="#3B2C24" stroke-width="2" stroke-linejoin="round"/>
    <circle cx="170" cy="112" r="19" fill="#FFF8DC" opacity=".22" stroke="#F5C84B" stroke-width="4"/>
    <circle cx="170" cy="112" r="14" fill="none" stroke="#fff" stroke-width="1.5" opacity=".45"/>
    <path d="M188 126Q202 170 160 196" fill="none" stroke="#F5C84B" stroke-width="2.5" stroke-linecap="round"/>
    <path d="M44 44Q64 28 86 44" fill="none" stroke="#F5E3C8" stroke-width="4" stroke-linecap="round" opacity=".6"/>
  `),

  'char-robot': (e) => wrap(e, ['#0C2340', '#12658E', '#38BDF8'], `
    <circle cx="128" cy="130" r="104" fill="#38BDF8" opacity=".11"/>
    <path d="M0 100H38M218 100H256M0 160H38M218 160H256" stroke="#7DD3FC" stroke-width="2" opacity=".4"/>
    <rect x="70" y="190" width="116" height="54" rx="18" fill="url(#metal)" stroke="#0B3554" stroke-width="5"/>
    <rect x="112" y="178" width="32" height="20" rx="7" fill="#1C4766"/>
    <rect x="74" y="66" width="108" height="122" rx="34" fill="url(#metal)" stroke="#0B3554" stroke-width="6"/>
    <rect x="90" y="86" width="76" height="54" rx="18" fill="#102B44" stroke="#38BDF8" stroke-width="4"/>
    <circle cx="110" cy="112" r="11" fill="#38BDF8"/><circle cx="146" cy="112" r="11" fill="#F43F5E"/>
    <circle cx="106" cy="108" r="3.5" fill="#fff"/><circle cx="142" cy="108" r="3.5" fill="#fff"/>
    <rect x="100" y="152" width="56" height="16" rx="8" fill="#102B44"/>
    <path d="M108 160H148" stroke="#7DD3FC" stroke-width="2" stroke-dasharray="5 5"/>
    <rect x="60" y="112" width="15" height="38" rx="7" fill="#F43F5E"/><rect x="181" y="112" width="15" height="38" rx="7" fill="#F43F5E"/>
    <path d="M128 66V38" stroke="#0B3554" stroke-width="6" stroke-linecap="round"/><circle cx="128" cy="30" r="11" fill="#FDE047" stroke="#0B3554" stroke-width="4"/>
    <path d="M84 44 76 30M172 44 180 30" stroke="#38BDF8" stroke-width="4" stroke-linecap="round"/>
    <circle cx="54" cy="200" r="9" fill="#F43F5E" opacity=".8"/><circle cx="206" cy="192" r="7" fill="#FDE047" opacity=".8"/>
  `),

  'char-dragon': (e) => wrap(e, ['#123C32', '#237A4B', '#F59E0B'], `
    <circle cx="128" cy="60" r="76" fill="#FDE047" opacity=".18"/>
    <path d="M34 160C2 134 8 86 36 66 28 100 48 120 70 132Z" fill="#F97316" stroke="#7C2D12" stroke-width="4" stroke-linejoin="round"/>
    <path d="M222 160C254 134 248 86 220 66 228 100 208 120 186 132Z" fill="#F97316" stroke="#7C2D12" stroke-width="4" stroke-linejoin="round"/>
    <path d="M64 154C64 100 98 76 136 78 174 80 198 112 194 154 190 190 160 212 128 212 92 212 64 190 64 154Z" fill="#38C26B" stroke="#14532D" stroke-width="5"/>
    <path d="M96 88 86 46 118 72M160 88 172 46 140 72" fill="#FDE047" stroke="#7C2D12" stroke-width="4" stroke-linejoin="round"/>
    <path d="M112 116Q126 104 140 116" fill="none" stroke="#14532D" stroke-width="5" stroke-linecap="round"/>
    <ellipse cx="128" cy="146" rx="36" ry="26" fill="#86EFAC" stroke="#14532D" stroke-width="4"/>
    <ellipse cx="128" cy="142" rx="12" ry="7" fill="#14532D"/>
    <circle cx="112" cy="124" r="7" fill="#FDE047" stroke="#14532D" stroke-width="3"/><circle cx="112" cy="124" r="2.5" fill="#14532D"/>
    <path d="M74 158 56 144 78 138 62 120 92 122" fill="#F97316" stroke="#7C2D12" stroke-width="3" stroke-linejoin="round"/>
    <path d="M112 182Q128 194 144 182" fill="none" stroke="#14532D" stroke-width="4" stroke-linecap="round"/>
    ${sparkle(206, 58, 0.62, '#FDE047', 0.9)}${sparkle(40, 62, 0.5, '#FDE047', 0.8)}
  `),

  'neon-horns': (e) => wrap(e, ['#12051F', '#3B0A5A', '#0A2C4A'], `
    <path d="M20 24H236V232H20Z" fill="none" stroke="#FF1F8F" stroke-width="3" opacity=".55"/>
    <circle cx="128" cy="132" r="108" fill="#FF1F8F" opacity=".1"/>
    <path d="M84 92C64 62 58 24 78 18 102 16 112 58 114 86Z" fill="url(#glass)" stroke="#FF1F8F" stroke-width="5" stroke-linejoin="round" opacity=".95"/>
    <path d="M172 92C192 62 198 24 178 18 154 16 144 58 142 86Z" fill="url(#glass)" stroke="#22D3EE" stroke-width="5" stroke-linejoin="round" opacity=".95"/>
    ${face({ cx: 128, cy: 144, r: 44, skin: '#2A163A', hair: '#10081C', shirt: '#160C26', hairStyle: 'short', eyes: 'open', mouth: 'grin', lip: '#FF4FA3', pupil: '#22D3EE', eyeLine: '#22D3EE' })}
    <path d="M84 132Q74 164 86 198M172 132Q182 164 170 198" fill="none" stroke="#22D3EE" stroke-width="4" stroke-linecap="round" opacity=".9"/>
    <path d="M68 226Q128 204 188 226" fill="none" stroke="#FF1F8F" stroke-width="4" stroke-linecap="round" opacity=".75"/>
    ${sparkle(44, 90, 0.55, '#22D3EE', 0.95)}${sparkle(212, 142, 0.5, '#FF1F8F', 0.95)}
  `),

  'neon-visor': (e) => wrap(e, ['#071427', '#1B1245', '#0A3950'], `
    <path d="M0 46H256M0 210H256" stroke="#22D3EE" stroke-width="2" opacity=".4"/>
    <path d="M22 32H234V224H22Z" fill="none" stroke="#A855F7" stroke-width="3" opacity=".5"/>
    <circle cx="128" cy="72" r="54" fill="#22D3EE" opacity=".12"/>
    <ellipse cx="128" cy="150" rx="92" ry="26" fill="#22D3EE" opacity=".18"/>
    ${face({ cx: 128, cy: 144, r: 42, skin: '#E4B698', hair: '#1A1730', shirt: '#141A35', hairStyle: 'short', eyes: 'none', mouth: 'smile', lip: '#C26A7E' })}
    <path d="M44 116Q70 92 128 96 186 92 212 116L204 152Q178 170 138 150L128 138 118 150Q78 170 52 152Z" fill="url(#glass)" stroke="#22D3EE" stroke-width="5" stroke-linejoin="round"/>
    <path d="M62 122Q88 108 120 116M136 116Q168 108 194 122" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".7"/>
    <path d="M70 142H116M140 142H186M76 151H106M150 151H180" stroke="#A855F7" stroke-width="3" stroke-linecap="round"/>
    <path d="M194 104 202 96M62 104 54 96" stroke="#F0ABFC" stroke-width="4" stroke-linecap="round"/>
    <rect x="112" y="204" width="32" height="8" rx="4" fill="#22D3EE" opacity=".7"/>
  `),

  'magic-stars': (e) => wrap(e, ['#251047', '#5B1D9C', '#D8A62C'], `
    <circle cx="128" cy="126" r="108" fill="#FDE047" opacity=".1"/>
    <ellipse cx="128" cy="180" rx="92" ry="24" fill="none" stroke="#FDE047" stroke-width="2.5" opacity=".55" transform="rotate(-12 128 180)"/>
    ${star(128, 56, 1.45, 'url(#gold)', 1, 0, '#FFF7C2', 2.5)}
    ${star(82, 74, 0.8, 'url(#gold)', 1, -14, '#FFF7C2', 1.5)}
    ${star(174, 74, 0.8, 'url(#gold)', 1, 14, '#FFF7C2', 1.5)}
    <path d="M74 80 88 78 86 102 128 122 170 102 168 78 182 80 184 114 128 140 72 114Z" fill="url(#gold)" stroke="#FFF3B0" stroke-width="3" stroke-linejoin="round"/>
    ${face({ cx: 128, cy: 174, r: 40, skin: '#F0C4A4', hair: '#2B1645', shirt: '#E9D5FF', hairStyle: 'long', eyes: 'open', mouth: 'smile', lip: '#B65C78', cheeks: true })}
    ${star(48, 138, 0.55, '#FFF1A8', 0.95, 12)}${star(212, 136, 0.6, '#F0ABFC', 0.95, -16)}${star(58, 206, 0.42, '#fff', 0.9)}${star(204, 206, 0.45, '#FFF1A8', 0.9)}
    ${sparkle(90, 34, 0.5, '#fff', 0.9)}${sparkle(166, 30, 0.45, '#fff', 0.9)}
  `),

  'magic-portal': (e) => wrap(e, ['#1A0B3D', '#5B21B6', '#0E7490'], `
    <circle cx="128" cy="128" r="112" fill="url(#nebula)" opacity=".3"/>
    <ellipse cx="128" cy="134" rx="82" ry="104" fill="none" stroke="#22D3EE" stroke-width="12" opacity=".55"/>
    <ellipse cx="128" cy="134" rx="72" ry="94" fill="none" stroke="#F472B6" stroke-width="5" opacity=".9"/>
    <ellipse cx="128" cy="134" rx="61" ry="83" fill="#160B38" stroke="#C084FC" stroke-width="3"/>
    <path d="M22 138Q34 46 114 30M234 126Q226 42 154 26M30 190Q48 238 118 244M230 186Q214 236 152 244" fill="none" stroke="#A7F3FF" stroke-width="4" stroke-linecap="round" opacity=".75"/>
    ${sparkle(54, 62, 0.7, '#FDE68A', 0.95)}${sparkle(206, 84, 0.55, '#F472B6', 0.95)}${sparkle(188, 216, 0.6, '#22D3EE', 0.95)}${sparkle(64, 214, 0.45, '#fff', 0.9)}
    ${face({ cx: 128, cy: 148, r: 37, skin: '#F0C2A3', hair: '#30144D', shirt: '#3B1D68', hairStyle: 'bun', eyes: 'open', mouth: 'smile', lip: '#BE6A86' })}
    <path d="M92 84Q128 62 164 84" fill="none" stroke="#A7F3FF" stroke-width="3" stroke-linecap="round" opacity=".8"/>
  `),

  'fire-breath': (e) => wrap(e, ['#2A0B0B', '#7A1E12', '#F97316'], `
    <circle cx="128" cy="132" r="112" fill="#EF4444" opacity=".14"/>
    <path d="M42 212C28 176 44 142 74 132 72 158 88 176 108 180 104 208 74 224 42 212Z" fill="url(#flame)" opacity=".82"/>
    <g transform="translate(74 132)">
      <path d="M-30 40C-38 0-28-46 4-62 34-46 42-4 30 40 20 66-20 66-30 40Z" fill="#E8AC8A" stroke="#5B2418" stroke-width="4"/>
      <path d="M-4-60C-24-78-34-52-30-36-22-50-10-54 0-48 12-56 26-48 32-34 34-56 18-74 6-64Z" fill="#3B1B16"/>
      <path d="M-18-22Q-8-30 2-22" fill="none" stroke="#3B1B16" stroke-width="4" stroke-linecap="round"/>
      <circle cx="-8" cy="-12" r="5" fill="#2A1510"/><circle cx="20" cy="-12" r="5" fill="#2A1510"/>
      <path d="M10 18C26 14 42 24 42 38 42 52 24 58 8 46Z" fill="#5B1A18" stroke="#3B1B16" stroke-width="3"/>
      <path d="M18 24C26 22 34 28 34 36 34 44 26 48 18 42Z" fill="#FDE047"/>
      <path d="M-16 56C-6 68 12 68 22 54L18 86-2 94-12 76Z" fill="#C0573C"/>
      <path d="M0 66 10 86" stroke="#F97316" stroke-width="3" stroke-linecap="round"/>
    </g>
    <path d="M120 150C154 108 186 84 228 86 210 112 204 138 218 168 184 160 156 172 132 188 144 172 140 160 120 150Z" fill="url(#flame)" stroke="#FFE28A" stroke-width="3" stroke-linejoin="round"/>
    <path d="M142 146C166 124 188 112 210 108 198 128 194 146 198 156 176 154 158 160 144 170 150 160 148 152 142 146Z" fill="#FFF3A6" opacity=".85"/>
    <circle cx="212" cy="60" r="4" fill="#FDE047"/><circle cx="182" cy="44" r="3" fill="#FB923C"/><circle cx="226" cy="206" r="4" fill="#FDE047" opacity=".85"/><circle cx="158" cy="214" r="3" fill="#FB923C"/>
    <path d="M40 46Q58 28 78 44" fill="none" stroke="#FDE047" stroke-width="3" stroke-linecap="round" opacity=".7"/>
  `),

  'smoke-halo': (e) => wrap(e, ['#202A35', '#4B5A6A', '#AAB7C4'], `
    <circle cx="128" cy="132" r="108" fill="#E2E8F0" opacity=".1"/>
    <ellipse cx="128" cy="64" rx="52" ry="15" fill="none" stroke="url(#smoke)" stroke-width="12"/>
    <path d="M80 74C52 82 48 112 74 118 104 124 112 92 88 88M176 74C204 82 208 112 182 118 152 124 144 92 168 88" fill="none" stroke="url(#smoke)" stroke-width="8" stroke-linecap="round"/>
    <path d="M128 58C108 40 112 18 132 20 152 22 150 44 136 52 162 48 172 22 148 10M106 94C84 104 90 132 112 132M150 94C172 104 166 132 144 132" fill="none" stroke="#D5DFE9" stroke-width="4" stroke-linecap="round" opacity=".55"/>
    ${face({ cx: 128, cy: 158, r: 41, skin: '#D9C7BA', hair: '#222B36', shirt: '#3B4856', hairStyle: 'short', eyes: 'closed', mouth: 'smile', lip: '#8A6F6A' })}
    <path d="M68 214Q96 192 128 200T190 210" fill="none" stroke="#CBD5E1" stroke-width="7" stroke-linecap="round" opacity=".4"/>
    <circle cx="48" cy="154" r="11" fill="#E2E8F0" opacity=".22"/><circle cx="210" cy="142" r="9" fill="#E2E8F0" opacity=".2"/>
    <circle cx="196" cy="64" r="4" fill="#F1F5F9" opacity=".75"/><circle cx="66" cy="44" r="3" fill="#F1F5F9" opacity=".6"/>
  `),

  'hearts-float': (e) => wrap(e, ['#6E1236', '#D93A6A', '#FFC1D4'], `
    <path d="M0 232Q54 202 108 226T226 214 256 232V256H0Z" fill="#8E1C45" opacity=".4"/>
    <path d="M40 244C36 200 62 184 76 156M120 244C118 190 148 176 156 128M198 238C192 190 218 168 224 132M158 96C158 68 176 56 180 28" fill="none" stroke="#FFD7E4" stroke-width="3" stroke-linecap="round" opacity=".4" stroke-dasharray="2 9"/>
    ${heart(58, 206, 1.15, '#FF7AA2', 1, -14, '#FFE4EE', 1.5)}
    ${heart(120, 178, 0.9, '#FF3D75', 1, 12, '#FFE4EE', 1.5)}
    ${heart(190, 196, 1.35, '#F43F5E', 1, 18, '#FFE4EE', 1.5)}
    ${heart(86, 118, 1.05, '#FF648C', 1, 8, '#FFE4EE', 1.5)}
    ${heart(152, 96, 0.82, '#FFB3C8', 1, -10)}
    ${heart(220, 132, 0.72, '#FF2D55', 1, 16)}
    ${heart(48, 72, 0.72, '#FF8FA3', 1, -18)}
    ${heart(120, 42, 0.55, '#FFF0F5', 0.95, 4)}
    ${heart(186, 46, 0.7, '#FFB3C8', 0.95, -8)}
    ${heart(32, 146, 0.5, '#FFC6D8', 0.9, 14)}
    ${heart(232, 60, 0.46, '#FFC6D8', 0.9, -20)}
    ${heart(144, 220, 0.5, '#FFE4EE', 0.9, 0)}
    ${sparkle(102, 76, 0.45, '#fff', 0.85)}${sparkle(202, 98, 0.4, '#fff', 0.8)}${sparkle(66, 164, 0.4, '#fff', 0.8)}
  `),

  'particles-confetti': (e) => wrap(e, ['#0B3F8A', '#6B2BC4', '#FF4C9A'], `
    <path d="M128 122 24 58 48 152 22 236 80 178 128 218 176 178 234 236 208 152 232 58Z" fill="#FDE047" opacity=".16"/>
    ${face({ cx: 128, cy: 152, r: 40, skin: '#F3C6A3', hair: '#2A1B18', shirt: '#F8F8FC', hairStyle: 'short', eyes: 'open', mouth: 'o', lip: '#A64B5B', brows: true })}
    <path d="M128 170C112 168 102 180 104 194 106 206 120 212 128 204 136 212 150 206 152 194 154 180 144 168 128 170Z" fill="#FB7185" opacity=".9"/>
    <rect x="48" y="48" width="18" height="12" rx="3" fill="#FDE047" transform="rotate(-24 57 54)"/>
    <rect x="192" y="44" width="20" height="10" rx="3" fill="#22D3EE" transform="rotate(18 202 49)"/>
    <rect x="72" y="96" width="16" height="9" rx="3" fill="#FB7185" transform="rotate(32 80 100)"/>
    <rect x="166" y="82" width="18" height="10" rx="3" fill="#FDE047" transform="rotate(-30 175 87)"/>
    <rect x="34" y="140" width="18" height="9" rx="3" fill="#22D3EE" transform="rotate(48 43 144)"/>
    <rect x="208" y="136" width="16" height="9" rx="3" fill="#F472B6" transform="rotate(-42 216 140)"/>
    <rect x="54" y="204" width="18" height="10" rx="3" fill="#FDE047" transform="rotate(22 63 209)"/>
    <rect x="190" y="202" width="18" height="9" rx="3" fill="#22D3EE" transform="rotate(-22 199 206)"/>
    <circle cx="96" cy="56" r="6" fill="#FB7185"/><circle cx="164" cy="42" r="5" fill="#FDE047"/><circle cx="218" cy="90" r="6" fill="#22D3EE"/><circle cx="40" cy="94" r="5" fill="#F472B6"/>
    <path d="M58 82Q82 62 104 76M158 64Q182 58 196 78M52 170Q70 186 86 182M180 172Q198 164 212 180" fill="none" stroke="#FFF1A8" stroke-width="4" stroke-linecap="round"/>
    ${star(90, 34, 0.42, '#FDE047', 1)}${star(176, 108, 0.35, '#fff', 0.95)}${sparkle(40, 230, 0.5, '#fff', 0.8)}${sparkle(222, 222, 0.5, '#fff', 0.8)}
  `),

  'bg-galaxy': (e) => wrap(e, ['#0B1035', '#3B1D8C', '#1CCFE8'], `
    <path d="M128 128C154 92 206 96 214 132 222 170 172 196 128 168 84 140 84 90 124 72 174 50 238 92 232 154 226 218 154 242 92 212 34 184 28 118 76 78" fill="none" stroke="#C084FC" stroke-width="10" opacity=".55" stroke-linecap="round"/>
    <path d="M128 128C150 102 188 104 196 132 204 160 168 180 136 160 102 138 104 104 132 92 168 78 212 106 208 152 202 198 148 214 100 190 56 166 54 120 88 92" fill="none" stroke="#22D3EE" stroke-width="5" opacity=".8" stroke-linecap="round"/>
    <rect x="62" y="48" width="132" height="160" rx="42" fill="#0B1338" opacity=".72" stroke="#F0ABFC" stroke-width="4"/>
    <rect x="72" y="58" width="112" height="140" rx="34" fill="none" stroke="#22D3EE" stroke-width="2.5" opacity=".8"/>
    ${face({ cx: 128, cy: 128, r: 34, skin: '#E8C6D6', hair: '#3B1D6B', shirt: '#4C1D95', hairStyle: 'bun', eyes: 'open', mouth: 'smile', lip: '#C084FC', pupil: '#1E1B4B' })}
    <circle cx="88" cy="84" r="4" fill="#fff"/><circle cx="178" cy="112" r="3" fill="#FDE68A"/><circle cx="92" cy="166" r="3.5" fill="#22D3EE"/><circle cx="166" cy="180" r="4" fill="#F0ABFC"/>
    ${star(42, 52, 0.42, '#fff', 0.9)}${star(218, 42, 0.36, '#FDE68A', 0.9)}${star(34, 196, 0.34, '#F0ABFC', 0.9)}${star(222, 198, 0.4, '#fff', 0.9)}${sparkle(54, 118, 0.5, '#fff', 0.85)}${sparkle(208, 136, 0.45, '#fff', 0.85)}
  `),

  'bg-neon-frame': (e) => wrap(e, ['#070713', '#14122E', '#270B40'], `
    <circle cx="44" cy="60" r="22" fill="#FF2D95" opacity=".22"/><circle cx="214" cy="72" r="28" fill="#00E5FF" opacity=".18"/><circle cx="52" cy="206" r="28" fill="#FDE047" opacity=".16"/><circle cx="212" cy="206" r="20" fill="#FF2D95" opacity=".22"/>
    <rect x="32" y="30" width="192" height="196" rx="34" fill="none" stroke="#FF2D95" stroke-width="10" opacity=".55"/>
    <rect x="32" y="30" width="192" height="196" rx="34" fill="none" stroke="#FF5FB2" stroke-width="4"/>
    <rect x="44" y="42" width="168" height="172" rx="26" fill="#10112A" stroke="#00E5FF" stroke-width="5"/>
    <path d="M44 62V42H64M192 42H212V62M212 192V214H192M64 214H44V192" fill="none" stroke="#FDE047" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
    ${face({ cx: 128, cy: 132, r: 42, skin: '#F0C6AC', hair: '#231A38', shirt: '#1C2448', hairStyle: 'long', eyes: 'open', mouth: 'smile', lip: '#FF6FA5', pupil: '#1E1B4B', cheeks: true })}
    <path d="M74 76Q92 62 110 74M146 74Q164 62 182 76" fill="none" stroke="#00E5FF" stroke-width="3" stroke-linecap="round" opacity=".7"/>
    ${sparkle(60, 110, 0.42, '#FDE047', 0.95)}${sparkle(196, 112, 0.42, '#00E5FF', 0.95)}${sparkle(72, 190, 0.35, '#FF5FB2', 0.9)}${sparkle(188, 190, 0.35, '#FDE047', 0.9)}
    <circle cx="66" cy="58" r="4" fill="#00E5FF"/><circle cx="196" cy="58" r="4" fill="#FF5FB2"/>
  `),

  'anim-rainbow': (e) => wrap(e, ['#1E7FC2', '#63C7EC', '#C8F3D2'], `
    <circle cx="206" cy="54" r="28" fill="#FFE66D"/>
    <path d="M206 12V4M206 96v8M244 54h8M160 54h-8M232 28l6-6M180 80l-6 6M180 28l-6-6M232 80l6 6" stroke="#FFF3A1" stroke-width="4" stroke-linecap="round"/>
    <path d="M28 176C28 94 74 44 128 44s100 50 100 132" fill="none" stroke="#FF5E6C" stroke-width="22"/>
    <path d="M40 176C40 102 80 58 128 58s88 44 88 118" fill="none" stroke="#FFB44A" stroke-width="15"/>
    <path d="M54 176C54 112 86 74 128 74s74 38 74 102" fill="none" stroke="#FFEB6B" stroke-width="13"/>
    <path d="M68 176C68 122 94 89 128 89s60 33 60 87" fill="none" stroke="#5EDB8B" stroke-width="12"/>
    <path d="M82 176C82 132 102 104 128 104s46 28 46 72" fill="none" stroke="#4CA9FF" stroke-width="11"/>
    <path d="M96 176C96 142 110 120 128 120s32 22 32 56" fill="none" stroke="#A56BFF" stroke-width="10"/>
    ${cloud(52, 190, 0.9, '#FFFFFF', 0.98)}
    ${cloud(202, 190, 0.9, '#F8FBFF', 0.98)}
    <circle cx="42" cy="186" r="3" fill="#6B7A90"/><circle cx="56" cy="186" r="3" fill="#6B7A90"/><path d="M44 194Q49 199 54 194" fill="none" stroke="#6B7A90" stroke-width="2" stroke-linecap="round"/>
    <circle cx="194" cy="186" r="3" fill="#6B7A90"/><circle cx="208" cy="186" r="3" fill="#6B7A90"/><path d="M196 194Q201 199 206 194" fill="none" stroke="#6B7A90" stroke-width="2" stroke-linecap="round"/>
    <path d="M0 228Q44 214 88 228T176 228 256 224V256H0Z" fill="#52B788" opacity=".65"/>
    ${heart(128, 226, 0.55, '#FF5E8A', 0.95, 0)}
  `),

  'anim-butterflies': (e) => wrap(e, ['#27C4D9', '#FFD86B', '#FFB6D9'], `
    <circle cx="128" cy="128" r="110" fill="#fff" opacity=".16"/>
    <path d="M0 222Q50 190 100 212T206 206 256 216V256H0Z" fill="#45B98A" opacity=".55"/>
    <path d="M36 206Q34 164 58 148M222 214Q222 178 198 160M72 48Q94 36 112 46" fill="none" stroke="#268E6A" stroke-width="3" stroke-linecap="round"/>
    ${star(46, 62, 0.42, '#fff', 0.95)}${star(214, 52, 0.4, '#fff', 0.95)}${star(196, 98, 0.3, '#FFF7C2', 0.9)}
    ${butterfly(58, 100, 0.95, -24, '#FF7DB4', '#FFD84D', '#5B2A4A')}
    ${butterfly(202, 92, 1.0, 20, '#4ED8FF', '#FF9ED2', '#1E3A5F')}
    ${butterfly(46, 174, 0.7, -10, '#FFD84D', '#FF8FC7', '#5B3B18')}
    ${butterfly(212, 168, 0.78, 16, '#A78BFA', '#4ED8FF', '#2F1B5E')}
    ${butterfly(128, 58, 0.62, 4, '#FF9ED2', '#FFD84D', '#5B2A4A')}
    ${face({ cx: 128, cy: 160, r: 42, skin: '#F3C7A6', hair: '#4C2B1E', shirt: '#FFF2D8', hairStyle: 'long', eyes: 'wink', mouth: 'smile', lip: '#C45B7B', cheeks: true })}
    <circle cx="82" cy="200" r="10" fill="#FF7DB4" opacity=".85"/><circle cx="82" cy="200" r="4" fill="#FFE66D"/><circle cx="174" cy="204" r="9" fill="#A78BFA" opacity=".85"/><circle cx="174" cy="204" r="3.5" fill="#FFE66D"/>
    ${sparkle(96, 118, 0.4, '#fff', 0.9)}${sparkle(160, 114, 0.36, '#fff', 0.9)}
  `),

  'interactive-wink-star': (e) => wrap(e, ['#251047', '#5B1D9C', '#FDE047'], `
    <circle cx="128" cy="128" r="112" fill="#FDE047" opacity=".11"/>
    <path d="M128 128 156 54 172 104 230 88 190 132 238 174 178 166 160 220 132 172 84 216 96 162 38 164 84 130 42 80 104 96Z" fill="url(#gold)" opacity=".82" stroke="#FFF7C2" stroke-width="3" stroke-linejoin="round"/>
    ${face({ cx: 128, cy: 152, r: 44, skin: '#F2C5A4', hair: '#2A1645', shirt: '#E9D5FF', hairStyle: 'short', eyes: 'wink', mouth: 'smile', lip: '#B95C78', cheeks: true })}
    <path d="M100 128 126 124 122 142 144 132 138 150 112 154 118 136Z" fill="#fff" opacity=".55"/>
    ${star(96, 82, 0.7, '#FFF3A6', 1, -12, '#fff', 1.5)}
    ${star(192, 202, 0.6, '#F0ABFC', 1, 16, '#fff', 1.2)}
    ${star(48, 196, 0.5, '#FFF3A6', 0.95, 8)}
    ${sparkle(202, 124, 0.55, '#fff', 0.95)}${sparkle(58, 120, 0.42, '#F0ABFC', 0.9)}${sparkle(70, 54, 0.4, '#fff', 0.9)}${sparkle(220, 68, 0.46, '#fff', 0.9)}
    <path d="M168 148 196 136 186 162 212 174 184 184 190 210 164 192 144 212 150 184Z" fill="#FDE047" opacity=".9" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/>
    <circle cx="176" cy="172" r="5" fill="#5B1D9C"/>
  `),

  'interactive-fireworks': (e) => wrap(e, ['#070B26', '#221046', '#0E4A6A'], `
    <path d="M0 232Q54 212 104 228T198 222 256 232V256H0Z" fill="#05081A" opacity=".65"/>
    <circle cx="82" cy="66" r="34" fill="none" stroke="#F472B6" stroke-width="3" opacity=".8"/>
    <path d="M82 20V8M82 124v-12M36 66H24M140 66h-12M50 34 40 24M114 98l10 10M114 34l10-10M50 98 40 108" stroke="#F472B6" stroke-width="4" stroke-linecap="round"/>
    <circle cx="82" cy="66" r="6" fill="#FDE047"/>
    <circle cx="192" cy="58" r="30" fill="none" stroke="#22D3EE" stroke-width="3" opacity=".85"/>
    <path d="M192 16V4M192 112V100M150 58h-12M246 58h-12M162 28l-9-9M222 88l9 9M222 28l9-9M162 88l-9 9" stroke="#22D3EE" stroke-width="4" stroke-linecap="round"/>
    <circle cx="192" cy="58" r="5.5" fill="#FDE047"/>
    <circle cx="136" cy="34" r="18" fill="none" stroke="#FB923C" stroke-width="2.5" opacity=".85"/>
    <path d="M136 6V0M136 62v-6M108 34h-6M170 34h-6" stroke="#FB923C" stroke-width="3" stroke-linecap="round"/>
    <circle cx="136" cy="34" r="4" fill="#fff"/>
    <path d="M62 92Q84 118 88 150M196 86Q180 116 172 150M136 56Q136 90 132 116" fill="none" stroke="#FFF1A8" stroke-width="2" stroke-dasharray="3 6" stroke-linecap="round" opacity=".65"/>
    ${face({ cx: 128, cy: 178, r: 40, skin: '#F1C3A2', hair: '#241535', shirt: '#FDE68A', hairStyle: 'bun', eyes: 'open', mouth: 'o', lip: '#B95C78', brows: true, look: -2 })}
    <circle cx="124" cy="196" r="10" fill="#6B1D37"/><circle cx="124" cy="196" r="5" fill="#F472B6" opacity=".65"/>
    ${sparkle(44, 140, 0.6, '#F472B6', 0.95)}${sparkle(220, 128, 0.55, '#FDE047', 0.95)}${star(164, 116, 0.4, '#22D3EE', 0.9)}${star(46, 206, 0.35, '#FDE047', 0.85)}
  `),
};

export function arEffectArtworkSvg(effect) {
  const make = ART[effect.id] || ART[`style-${effect.style}`];
  if (!make) {
    const [a, b] = effect.palette || ['#7c3aed', '#22d3ee'];
    return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256"><rect width="256" height="256" fill="${a}"/><circle cx="128" cy="128" r="74" fill="${b}" opacity=".7"/></svg>`;
  }
  return make(effect);
}

export const AR_EFFECT_ARTWORK_IDS = Object.keys(ART);
