import type { CreateAudience, CreateMedia, CreateMusic } from '@/store/createStore';
import type { SharedEditorDraft } from '@/src/screens/TikTokStyleEditor/editorDraft';
import type { EditorClip, StickerKind, TextFont } from '@/src/types/create';
import type { ReelDraftState, ReelStickerType, ReelTextFont } from './reelDraft';

const FONTS: Record<ReelTextFont, TextFont> = {
  classic: 'Classic', modern: 'Modern', neon: 'Neon', typewriter: 'Typewriter', strong: 'Bold',
};

const STICKERS: Record<ReelStickerType, StickerKind> = {
  location: 'Location', mention: 'Mention', hashtag: 'Hashtag', poll: 'Poll', quiz: 'Question',
  question: 'Question', music: 'Music', gif: 'GIF', countdown: 'Timer', link: 'Emoji',
  time: 'Timer', weather: 'Emoji', smiley: 'Emoji',
};

const AUDIENCES = {
  Everyone: 'EVERYONE', Friends: 'FRIENDS', Subscribers: 'SUBSCRIBERS', 'Only you': 'ONLY_ME',
  'Followers only': 'FOLLOWERS_ONLY', 'Close friends': 'CLOSE_FRIENDS',
} as const;

function makeClip(item: Pick<EditorClip, 'id' | 'uri' | 'width' | 'height'>, duration: number, start: number, end: number): EditorClip {
  return { ...item, type: 'video', sourceDuration: duration, start, end };
}

/** Translate in-progress projects without making the new editor depend on the old UI. */
export function legacyReelHandoff(legacy: ReelDraftState, create: {
  media: CreateMedia[];
  caption: string;
  audience: CreateAudience;
  music: CreateMusic | null;
  reelCover: string | null;
}): SharedEditorDraft | null {
  const videos = create.media.filter((item) => item.type === 'video' && item.uri);
  const first = videos[0];
  const uri = legacy.video || first?.uri;
  if (!uri) return null;
  const duration = Math.max(1, legacy.video ? legacy.duration || 15 : first?.duration || 15);
  const ranges = legacy.video === uri && legacy.clips.length ? legacy.clips :
    [{ id: 'first', start: legacy.trim.start, end: legacy.trim.end }];
  const clips = ranges.map(({ id, start, end }) => {
    const from = Math.min(Math.max(0, start || 0), duration - 0.1);
    return makeClip({ id: `legacy-${id}`, uri, width: first?.width, height: first?.height },
      duration, from, Math.max(from + 0.1, Math.min(duration, end || duration)));
  });
  for (const [index, video] of videos.entries()) {
    if (index === 0 && video.uri === uri) continue;
    const length = Math.max(1, video.duration || 15);
    clips.push(makeClip({ id: `legacy-extra-${index}`, uri: video.uri, width: video.width, height: video.height }, length, 0, length));
  }

  const audio = create.music ?? (legacy.audio ? {
    id: legacy.audio.id, title: legacy.audio.title, artist: legacy.audio.artist, previewUrl: legacy.audio.url,
    startTime: 0, trackDuration: legacy.audio.duration,
  } : null);
  const cover = legacy.cover ?? create.reelCover;

  return {
    clips, currentClip: 0, speed: legacy.speed, storyMode: false,
    audience: AUDIENCES[create.audience], caption: create.caption,
    texts: legacy.texts.map((item) => ({
      ...item, font: FONTS[item.font], background: item.style === 'box',
      appearance: item.style === 'glow' ? 'glow' : 'plain', animation: 'None',
      scale: item.size / 22, rotation: item.rotation * Math.PI / 180,
    })),
    stickers: legacy.stickers.map((item) => ({
      id: item.id, kind: STICKERS[item.type],
      label: item.data.giphyUrl ?? item.data.place ?? item.data.username ?? item.data.tag ??
        item.data.question ?? item.data.prompt ?? item.data.title ?? item.data.eventName ?? item.data.time ??
        item.data.city ?? item.data.url ?? '',
      emoji: item.type === 'smiley' ? '😊' : '', x: item.x, y: item.y,
      scale: item.size, rotation: item.rotation * Math.PI / 180, start: item.start, end: item.end, animation: 'None',
    })),
    music: audio ? { ...audio, startTime: audio.startTime ?? 0, previewUrl: audio.previewUrl ?? undefined } : null,
    musicMuted: false, musicLevel: legacy.video ? legacy.mix.musicVolume / 100 : 1,
    videoVolume: legacy.video ? legacy.mix.originalVolume / 100 : 1,
    videoSize: '9:16', videoTransform: { scale: 1, x: 0, y: 0 },
    photoRatios: {}, photoTransforms: {}, slideFilters: {}, effectId: legacy.effect?.id ?? 'normal',
    transition: 'none', strokes: [], captions: [],
    cover: cover ? { kind: 'picture', uri: cover, text: '', color: '#FFFFFF' } : undefined,
  };
}
