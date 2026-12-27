/**
 * Esogram AR Effects catalogue.
 *
 * The runtime is Jeeliz FaceFilter (Apache-2.0). Every effect in this list is
 * an Esogram original procedural effect: face masks, animals, beauty touches,
 * projected 3D props and particle systems drawn by our own runtime. No DeepAR
 * paid effects or third-party demo models are redistributed here. The engine
 * files live in R2 with their Apache-2.0 notice and the app caches them on the
 * device with the effect manifest.
 */
export const AR_EFFECT_CATEGORIES = [
  'Trending',
  'New Effects',
  'Face Masks',
  'Animal Effects',
  'Beauty Effects',
  'Funny Faces',
  '3D Characters',
  'Neon Effects',
  'Magic Effects',
  'Fire and Smoke',
  'Hearts and Particles',
  'Background Effects',
  'Animated Effects',
  'Interactive Effects',
];

const ORIGINAL_LICENCE = {
  name: 'Esogram original procedural effect',
  redistribution: 'owned',
  commercialUse: 'Allowed inside Esogram; no third-party model or texture is included.',
  attribution: 'Esogram',
  attributionRequired: false,
  sourceUrl: 'https://esogram.com',
};

/** All effects use the free Apache-2.0 Jeeliz tracker. */
export const AR_EFFECTS = [
  {
    id: 'trending-pulse-hearts',
    name: 'Pulse Hearts',
    category: 'Trending',
    description: 'Floating neon hearts that pulse with your face.',
    kind: 'hearts', style: 'pulse', palette: ['#ff2d55', '#ff7aa8', '#ffffff'],
    tags: ['hearts', 'trending', 'animated'], isNew: true, trendingRank: 1, durationMs: 0,
  },
  {
    id: 'trending-neon-shades',
    name: 'Neon Shades',
    category: 'Trending',
    description: 'Glowing cyber sunglasses that follow every head turn.',
    kind: 'neon', style: 'shades', palette: ['#00e5ff', '#ff2df7', '#111827'],
    tags: ['neon', '3d', 'trending'], isNew: true, trendingRank: 2, durationMs: 0,
  },
  {
    id: 'new-aurora-butterflies',
    name: 'Aurora Butterflies',
    category: 'New Effects',
    description: 'Iridescent butterflies around a soft aurora crown.',
    kind: 'animated', style: 'butterflies', palette: ['#7c3aed', '#22d3ee', '#f0abfc'],
    tags: ['new', 'animated', 'nature'], isNew: true, trendingRank: 3, durationMs: 0,
  },
  {
    id: 'new-golden-halo',
    name: 'Golden Halo',
    category: 'New Effects',
    description: 'A rotating gold halo with drifting light dust.',
    kind: 'magic', style: 'halo', palette: ['#fde68a', '#f59e0b', '#ffffff'],
    tags: ['new', 'magic', '3d'], isNew: true, trendingRank: 4, durationMs: 0,
  },
  {
    id: 'mask-cat',
    name: 'Cat Mask',
    category: 'Face Masks',
    description: 'Cat ears, soft pink nose and whiskers painted on your face.',
    kind: 'mask', style: 'cat', palette: ['#1f2937', '#f9a8d4', '#ffffff'],
    tags: ['mask', 'cat', 'face'], isNew: false, trendingRank: 5, durationMs: 0,
  },
  {
    id: 'mask-superhero',
    name: 'Superhero Mask',
    category: 'Face Masks',
    description: 'A bold comic mask with animated eye light.',
    kind: 'mask', style: 'superhero', palette: ['#2563eb', '#facc15', '#dc2626'],
    tags: ['mask', 'hero', 'face'], isNew: false, trendingRank: 6, durationMs: 0,
  },
  {
    id: 'animal-puppy',
    name: 'Puppy Face',
    category: 'Animal Effects',
    description: 'Fluffy puppy ears and a wagging tongue.',
    kind: 'animal', style: 'dog', palette: ['#b45309', '#fef3c7', '#fb7185'],
    tags: ['animal', 'dog', 'ears'], isNew: false, trendingRank: 7, durationMs: 0,
  },
  {
    id: 'animal-bunny',
    name: 'Bunny Ears',
    category: 'Animal Effects',
    description: 'Tall springy bunny ears with a twitching nose.',
    kind: 'animal', style: 'bunny', palette: ['#f5f3ff', '#f9a8d4', '#be185d'],
    tags: ['animal', 'bunny', 'ears'], isNew: false, trendingRank: 8, durationMs: 0,
  },
  {
    id: 'beauty-glow',
    name: 'Soft Glow',
    category: 'Beauty Effects',
    description: 'A soft beauty glow with tiny light sparkles.',
    kind: 'beauty', style: 'glow', palette: ['#fbcfe8', '#fef3c7', '#ffffff'],
    tags: ['beauty', 'glow', 'skin'], isNew: false, trendingRank: 9, durationMs: 0,
  },
  {
    id: 'beauty-rose',
    name: 'Rose Blush',
    category: 'Beauty Effects',
    description: 'Rosy cheeks, soft lips and petal sparkles.',
    kind: 'beauty', style: 'rose', palette: ['#fb7185', '#fecdd3', '#be123c'],
    tags: ['beauty', 'blush', 'lips'], isNew: false, trendingRank: 10, durationMs: 0,
  },
  {
    id: 'funny-big-eyes',
    name: 'Googly Eyes',
    category: 'Funny Faces',
    description: 'Silly wobbling eyes that follow your head tilt.',
    kind: 'funny', style: 'bigeyes', palette: ['#ffffff', '#111827', '#22c55e'],
    tags: ['funny', 'eyes', 'googly'], isNew: false, trendingRank: 11, durationMs: 0,
  },
  {
    id: 'funny-mustache',
    name: 'Disguise Mustache',
    category: 'Funny Faces',
    description: 'A curly mustache and tiny monocle.',
    kind: 'funny', style: 'mustache', palette: ['#111827', '#f59e0b', '#ffffff'],
    tags: ['funny', 'mustache', 'face'], isNew: false, trendingRank: 12, durationMs: 0,
  },
  {
    id: 'char-robot',
    name: 'Robot Buddy',
    category: '3D Characters',
    description: 'A little 3D robot head that stays locked to your face.',
    kind: 'character3d', style: 'robot', palette: ['#38bdf8', '#e2e8f0', '#f43f5e'],
    tags: ['3d', 'character', 'robot'], isNew: false, trendingRank: 13, durationMs: 0,
  },
  {
    id: 'char-dragon',
    name: 'Baby Dragon',
    category: '3D Characters',
    description: 'A friendly low-poly dragon with flapping wings.',
    kind: 'character3d', style: 'dragon', palette: ['#22c55e', '#f97316', '#fde047'],
    tags: ['3d', 'character', 'dragon'], isNew: false, trendingRank: 14, durationMs: 0,
  },
  {
    id: 'neon-horns',
    name: 'Neon Devil Horns',
    category: 'Neon Effects',
    description: 'Bright neon horns and a glowing outline.',
    kind: 'neon', style: 'horns', palette: ['#ff1f8f', '#7c3aed', '#22d3ee'],
    tags: ['neon', 'horns', 'glow'], isNew: false, trendingRank: 15, durationMs: 0,
  },
  {
    id: 'neon-visor',
    name: 'Neon Visor',
    category: 'Neon Effects',
    description: 'A futuristic visor with scanning light lines.',
    kind: 'neon', style: 'visor', palette: ['#22d3ee', '#a855f7', '#0f172a'],
    tags: ['neon', 'visor', 'future'], isNew: false, trendingRank: 16, durationMs: 0,
  },
  {
    id: 'magic-stars',
    name: 'Star Crown',
    category: 'Magic Effects',
    description: 'Spinning stars orbiting a crown above your head.',
    kind: 'magic', style: 'stars', palette: ['#fde047', '#a855f7', '#ffffff'],
    tags: ['magic', 'stars', 'crown'], isNew: false, trendingRank: 17, durationMs: 0,
  },
  {
    id: 'magic-portal',
    name: 'Magic Portal',
    category: 'Magic Effects',
    description: 'A swirling glowing portal frame around your face.',
    kind: 'magic', style: 'portal', palette: ['#8b5cf6', '#22d3ee', '#f472b6'],
    tags: ['magic', 'portal', 'animated'], isNew: false, trendingRank: 18, durationMs: 0,
  },
  {
    id: 'fire-breath',
    name: 'Fire Breath',
    category: 'Fire and Smoke',
    description: 'Open your mouth to breathe cartoon flames.',
    kind: 'fire', style: 'breath', palette: ['#fb923c', '#ef4444', '#fde047'],
    tags: ['fire', 'interactive', 'mouth'], isNew: false, trendingRank: 19, durationMs: 0, interactive: true,
  },
  {
    id: 'smoke-halo',
    name: 'Smoke Halo',
    category: 'Fire and Smoke',
    description: 'Slow curling smoke rings drifting behind you.',
    kind: 'fire', style: 'smoke', palette: ['#94a3b8', '#e2e8f0', '#475569'],
    tags: ['smoke', 'animated'], isNew: false, trendingRank: 20, durationMs: 0,
  },
  {
    id: 'hearts-float',
    name: 'Heart Shower',
    category: 'Hearts and Particles',
    description: 'A shower of tiny hearts floating up the screen.',
    kind: 'hearts', style: 'shower', palette: ['#f43f5e', '#fb7185', '#fecdd3'],
    tags: ['hearts', 'particles', 'animated'], isNew: false, trendingRank: 21, durationMs: 0,
  },
  {
    id: 'particles-confetti',
    name: 'Confetti Pop',
    category: 'Hearts and Particles',
    description: 'Colourful confetti that bursts around your face.',
    kind: 'hearts', style: 'confetti', palette: ['#f59e0b', '#22c55e', '#3b82f6', '#ec4899'],
    tags: ['particles', 'confetti', 'fun'], isNew: false, trendingRank: 22, durationMs: 0,
  },
  {
    id: 'bg-galaxy',
    name: 'Galaxy Frame',
    category: 'Background Effects',
    description: 'A deep galaxy nebula with twinkling stars around the camera.',
    kind: 'background', style: 'galaxy', palette: ['#312e81', '#7c3aed', '#22d3ee'],
    tags: ['background', 'galaxy', 'space'], isNew: false, trendingRank: 23, durationMs: 0,
  },
  {
    id: 'bg-neon-frame',
    name: 'Neon Frame',
    category: 'Background Effects',
    description: 'Animated neon border and bokeh lights behind your selfie.',
    kind: 'background', style: 'neonframe', palette: ['#ff2d95', '#00e5ff', '#fde047'],
    tags: ['background', 'neon', 'frame'], isNew: false, trendingRank: 24, durationMs: 0,
  },
  {
    id: 'anim-rainbow',
    name: 'Rainbow Arc',
    category: 'Animated Effects',
    description: 'A moving rainbow arch and happy clouds.',
    kind: 'animated', style: 'rainbow', palette: ['#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#8b5cf6'],
    tags: ['animated', 'rainbow', 'fun'], isNew: false, trendingRank: 25, durationMs: 0,
  },
  {
    id: 'anim-butterflies',
    name: 'Flutter Friends',
    category: 'Animated Effects',
    description: 'Butterflies that flutter around your face.',
    kind: 'animated', style: 'butterflies', palette: ['#f472b6', '#38bdf8', '#fde047'],
    tags: ['animated', 'butterflies', 'nature'], isNew: false, trendingRank: 26, durationMs: 0,
  },
  {
    id: 'interactive-wink-star',
    name: 'Wink Star',
    category: 'Interactive Effects',
    description: 'Open your mouth or tilt your head to make the stars burst.',
    kind: 'interactive', style: 'winkstar', palette: ['#fde047', '#a855f7', '#ffffff'],
    tags: ['interactive', 'stars', 'reaction'], isNew: false, trendingRank: 27, durationMs: 0, interactive: true,
  },
  {
    id: 'interactive-fireworks',
    name: 'Mouth Fireworks',
    category: 'Interactive Effects',
    description: 'Open your mouth to launch fireworks above you.',
    kind: 'interactive', style: 'fireworks', palette: ['#f472b6', '#22d3ee', '#fde047', '#fb923c'],
    tags: ['interactive', 'fireworks', 'mouth'], isNew: false, trendingRank: 28, durationMs: 0, interactive: true,
  },
].map((effect, index) => ({
  ...effect,
  engine: 'jeeliz-facefilter',
  engineVersion: '3.4.3',
  version: 1,
  sortOrder: index + 1,
  assetKey: `effects/${effect.id}/manifest.json`,
  thumbnailKey: `effects/${effect.id}/thumb.png`,
  licence: ORIGINAL_LICENCE,
}));

export const AR_ENGINE_FILES = {
  script: { key: 'effects/engine/jeelizFaceFilter.js', name: 'jeelizFaceFilter.js', contentType: 'application/javascript' },
  network: { key: 'effects/engine/NN_4EXPR_1.json', name: 'NN_4EXPR_1.json', contentType: 'application/json' },
  licence: { key: 'effects/engine/LICENSE-JEELIZ.txt', name: 'LICENSE-JEELIZ.txt', contentType: 'text/plain' },
};

export function arEffectManifest(effect) {
  return {
    id: effect.id,
    name: effect.name,
    category: effect.category,
    kind: effect.kind,
    style: effect.style,
    palette: effect.palette,
    interactive: Boolean(effect.interactive),
    version: effect.version,
    engine: { name: effect.engine, version: effect.engineVersion, network: 'NN_4EXPR_1' },
    render: {
      kind: effect.kind,
      style: effect.style,
      palette: effect.palette,
      maxFaces: 1,
      targetFps: 30,
    },
    performance: { resolution: 'face-crop-720', maxFaces: 1, preferFrontCamera: true },
    licence: effect.licence,
  };
}

export function arEffectThumbnailSvg(effect) {
  const [a, b, c] = effect.palette;
  const label = effect.name.replace(/[<>&]/g, '');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
<defs><radialGradient id="g" cx="50%" cy="42%" r="65%"><stop offset="0" stop-color="${b}"/><stop offset="0.58" stop-color="${a}"/><stop offset="1" stop-color="#111827"/></radialGradient></defs>
<rect width="256" height="256" rx="28" fill="url(#g)"/>
<circle cx="128" cy="118" r="54" fill="none" stroke="${c}" stroke-width="6" opacity="0.85"/>
<circle cx="108" cy="110" r="7" fill="${c}"/><circle cx="148" cy="110" r="7" fill="${c}"/>
<path d="M104 140 Q128 164 152 140" fill="none" stroke="${c}" stroke-width="6" stroke-linecap="round"/>
<path d="M66 64 L92 26 L114 64 M142 64 L164 26 L190 64" fill="${c}" opacity="0.92"/>
<text x="128" y="232" text-anchor="middle" font-family="Arial, sans-serif" font-size="18" font-weight="700" fill="#ffffff">${label.slice(0, 22)}</text>
</svg>`;
}
