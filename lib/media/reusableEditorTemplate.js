const FILTERS = ['Normal', 'Saudade', 'Cafuné', 'Borogodó', 'Paris', 'Los Angeles', 'Oslo'];
const FONTS = ['Classic', 'Modern', 'Bold', 'Comic', 'Elegance', 'Neon', 'Retro', 'Signature', 'Printer', 'Typewriter', 'Lyrical', 'Ice Cube', 'Verve', 'Oxygen', 'Comic Sans', 'TALLHAUS', 'Vintage', 'Bomb'];
const ANIMATIONS = ['None', 'Fade In', 'Pop', 'Slide', 'Bounce'];
const RATIOS = ['original', '1:1', '3:4', '4:5', '9:16', '16:9'];
const SHARED_EMOJI = Array.from('😀🔥❤⭐🎉✨💯🙌😂🌟😍🎄⛄🎅🔔💖');
const pick = (value, list, fallback) => list.includes(value) ? value : fallback;
const number = (value, low, high, fallback) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.max(low, Math.min(high, value)) : fallback;
const unit = (value, fallback = 0) => number(value, 0, 1, fallback);
const validObject = (value) => value != null && typeof value === 'object' && !Array.isArray(value);

function transform(raw) {
  const scale = number(raw?.scale, 1, 5, 1);
  const limit = (scale - 1) / 2;
  return { scale, x: number(raw?.x, -limit, limit, 0), y: number(raw?.y, -limit, limit, 0) };
}
function overlay(raw) {
  const start = unit(raw.start);
  return {
    x: unit(raw.x, 0.5), y: unit(raw.y, 0.5), start, end: Math.max(start, unit(raw.end, 1)),
    scale: number(raw.scale, 0.3, 4, 1), rotation: number(raw.rotation, -8 * Math.PI, 8 * Math.PI, 0),
    animation: pick(raw.animation, ANIMATIONS, 'None'),
  };
}
function objects(list, limit) {
  return Array.isArray(list) ? list.slice(0, limit).filter(validObject) : [];
}

/** Public shape. No original text, media, file names, URLs, or identifiers survive. */
export function parseReusableEditorTemplate(raw) {
  if (!validObject(raw) || raw.version !== 1) return null;
  const slots = objects(raw.slots, 20).filter(({ kind }) => kind === 'photo' || kind === 'video').map((slot) => {
    const from = unit(slot.from);
    return {
      kind: slot.kind, from, to: Math.max(from, unit(slot.to, 1)),
      filter: pick(slot.filter, FILTERS, 'Normal'), intensity: number(slot.intensity, 0, 100, 100),
      ratio: pick(slot.ratio, RATIOS, 'original'), crop: transform(slot.crop),
    };
  });
  if (!slots.length || slots.some((slot) => slot.kind !== slots[0].kind)) return null;
  const texts = objects(raw.texts, 30).map((value) => ({
    ...overlay(value), font: pick(value.font, FONTS, 'Classic'), align: pick(value.align, ['left', 'center', 'right'], 'center'),
    appearance: pick(value.appearance, ['plain', 'glow', 'outline'], 'plain'),
    color: typeof value.color === 'string' && /^#[a-f\d]{6}$/i.test(value.color) ? value.color : '#FFFFFF',
    background: value.background === true,
    ...(value.backgroundStyle && ['none', 'solid', 'outline', 'translucent'].includes(value.backgroundStyle) ? { backgroundStyle: value.backgroundStyle } : {}),
  })).filter(({ start, end }) => end > start);
  const stickers = objects(raw.stickers, 30).flatMap((value) => {
    const emoji = typeof value.emoji === 'string' ? value.emoji.replace(/\uFE0F/g, '') : '';
    if (!SHARED_EMOJI.includes(emoji)) return [];
    return [{ ...overlay(value), emoji: value.emoji }];
  }).filter(({ start, end }) => end > start);
  const speed = number(raw.speed, 0.25, 4, 1);
  const transition = pick(raw.transition, ['none', 'fade', 'flash', 'zoom'], 'none');
  const musicStart = number(raw.musicStart, 0, 3600, 0);
  const videoRatio = pick(raw.videoRatio, RATIOS.slice(1), '9:16');
  const videoCrop = transform(raw.videoCrop);
  return { version: 1, slots, texts, stickers, speed, transition, musicStart, videoRatio, videoCrop };
}

export function hasReusableEdits(template) {
  return !!template && (template.speed !== 1 || template.transition !== 'none' || template.musicStart > 0 ||
    template.videoRatio !== '9:16' || template.videoCrop.scale > 1 || template.texts.length > 0 || template.stickers.length > 0 ||
    template.slots.some((slot) => slot.from > 0 || slot.to < 1 || slot.filter !== 'Normal' || slot.crop.scale > 1 || slot.ratio !== 'original'));
}

/** Map normalized slots to the user's clips. Keep the user's own files and order. */
export function fitTemplateClips(clips, template) {
  return clips.map((clip, index) => {
    const slot = template.slots[index];
    if (!slot || slot.kind !== clip.type || clip.type !== 'video') return clip;
    const minimum = Math.min(0.5, clip.sourceDuration);
    const start = Math.min(clip.sourceDuration - minimum, clip.sourceDuration * slot.from);
    return { ...clip, start, end: Math.min(clip.sourceDuration, Math.max(start + minimum, clip.sourceDuration * slot.to)) };
  });
}
