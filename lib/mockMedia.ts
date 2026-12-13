/**
 * Demo device library for the web build.
 *
 * `expo-media-library` only reads the real gallery on iOS and Android.
 * The browser has no gallery API, so the web build shows this fixed set. It is
 * device media (photos and clips), not accounts or API data: a phone never
 * imports this file because `Platform.OS === 'web'` guards every use.
 *
 * The images are public placeholder photos, so the picker renders on web.
 */
import type { PickerAlbum, PickerAsset } from './mediaPickerData';

type Demo = {
  id: string;
  seed: string;
  type: PickerAsset['type'];
  width: number;
  height: number;
  duration: number;
  albumId: string;
};

const DEMOS: Demo[] = [
  { id: 'web-1', seed: 'eso-picker-1', type: 'image', width: 1080, height: 1920, duration: 0, albumId: 'camera-roll' },
  { id: 'web-2', seed: 'eso-picker-2', type: 'video', width: 1080, height: 1920, duration: 14, albumId: 'camera-roll' },
  { id: 'web-3', seed: 'eso-picker-3', type: 'image', width: 1440, height: 1080, duration: 0, albumId: 'camera-roll' },
  { id: 'web-4', seed: 'eso-picker-4', type: 'image', width: 1080, height: 1350, duration: 0, albumId: 'screenshots' },
  { id: 'web-5', seed: 'eso-picker-5', type: 'video', width: 1080, height: 1920, duration: 32, albumId: 'videos' },
  { id: 'web-6', seed: 'eso-picker-6', type: 'image', width: 1080, height: 1080, duration: 0, albumId: 'favorites' },
  { id: 'web-7', seed: 'eso-picker-7', type: 'video', width: 1920, height: 1080, duration: 8, albumId: 'camera-roll' },
  { id: 'web-8', seed: 'eso-picker-8', type: 'image', width: 1080, height: 1920, duration: 0, albumId: 'downloads' },
  { id: 'web-9', seed: 'eso-picker-9', type: 'image', width: 1080, height: 1440, duration: 0, albumId: 'whatsapp' },
  { id: 'web-10', seed: 'eso-picker-10', type: 'video', width: 1080, height: 1920, duration: 96, albumId: 'videos' },
  { id: 'web-11', seed: 'eso-picker-11', type: 'image', width: 1080, height: 1080, duration: 0, albumId: 'camera-roll' },
  { id: 'web-12', seed: 'eso-picker-12', type: 'image', width: 1080, height: 1920, duration: 0, albumId: 'camera-roll' },
];

const url = (seed: string, width = 600, height = 600) =>
  `https://picsum.photos/seed/${seed}/${width}/${height}`;

/** Public sample clips, so the browser can play a demo video. */
const SAMPLE_VIDEOS = [
  'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4',
  'https://media.w3.org/2010/05/sintel/trailer.mp4',
];

export const MOCK_MEDIA: PickerAsset[] = DEMOS.map((demo) => {
  const clip = DEMOS.filter((item) => item.type === 'video').indexOf(demo);
  return {
    id: demo.id,
    // A video points at a sample clip; its tile still comes from the photo.
    uri: demo.type === 'video' ? SAMPLE_VIDEOS[clip % SAMPLE_VIDEOS.length] : url(demo.seed, 900, 1200),
    thumbnail: url(demo.seed, 300, 300),
    type: demo.type,
    width: demo.width,
    height: demo.height,
    duration: demo.duration,
    albumId: demo.albumId,
    creationTime: Date.now() - DEMOS.indexOf(demo) * 60000,
  };
});

export const MOCK_ALBUMS: PickerAlbum[] = [
  { id: 'recents', title: 'Recents', count: MOCK_MEDIA.length, cover: MOCK_MEDIA[0]?.thumbnail },
  { id: 'favorites', title: 'Favorites', count: MOCK_MEDIA.filter((item) => item.albumId === 'favorites').length, cover: MOCK_MEDIA[5]?.thumbnail },
  { id: 'camera-roll', title: 'Camera Roll', count: MOCK_MEDIA.filter((item) => item.albumId === 'camera-roll').length, cover: MOCK_MEDIA[1]?.thumbnail },
  { id: 'screenshots', title: 'Screenshots', count: MOCK_MEDIA.filter((item) => item.albumId === 'screenshots').length, cover: MOCK_MEDIA[3]?.thumbnail },
  { id: 'videos', title: 'Videos', count: MOCK_MEDIA.filter((item) => item.albumId === 'videos').length, cover: MOCK_MEDIA[4]?.thumbnail },
  { id: 'downloads', title: 'Downloads', count: MOCK_MEDIA.filter((item) => item.albumId === 'downloads').length, cover: MOCK_MEDIA[7]?.thumbnail },
  { id: 'whatsapp', title: 'WhatsApp Images', count: MOCK_MEDIA.filter((item) => item.albumId === 'whatsapp').length, cover: MOCK_MEDIA[8]?.thumbnail },
];

/** Assets for one demo album, or the whole library for Recents. */
export function mockAssetsForAlbum(albumId: string | null): PickerAsset[] {
  if (!albumId || albumId === 'recents') return MOCK_MEDIA;
  return MOCK_MEDIA.filter((item) => item.albumId === albumId);
}
