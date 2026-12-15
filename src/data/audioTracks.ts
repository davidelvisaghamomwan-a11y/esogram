import type { AudioTrack } from '../types/create';

/**
 * Music catalogue for the Audio sheet. These are sample tracks used to preview
 * a sound before a real music catalogue is connected.
 */
export const AUDIO_TRACKS: AudioTrack[] = [
  {
    id: 'track-01',
    title: 'Golden Hour',
    artist: 'Sample Studio',
    duration: 215,
    previewUrl: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3',
  },
  {
    id: 'track-02',
    title: 'Night Drive',
    artist: 'Sample Studio',
    duration: 198,
    previewUrl: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-2.mp3',
  },
  {
    id: 'track-03',
    title: 'Slow Motion',
    artist: 'Sample Studio',
    duration: 242,
    previewUrl: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-3.mp3',
  },
  {
    id: 'track-04',
    title: 'City Lights',
    artist: 'Sample Studio',
    duration: 187,
    previewUrl: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-4.mp3',
  },
  {
    id: 'track-05',
    title: 'Soft Focus',
    artist: 'Sample Studio',
    duration: 230,
    previewUrl: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-5.mp3',
  },
  {
    id: 'track-06',
    title: 'Weekend Run',
    artist: 'Sample Studio',
    duration: 205,
    previewUrl: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-6.mp3',
  },
  {
    id: 'track-07',
    title: 'Ocean Air',
    artist: 'Sample Studio',
    duration: 261,
    previewUrl: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-7.mp3',
  },
  {
    id: 'track-08',
    title: 'Paper Planes',
    artist: 'Sample Studio',
    duration: 176,
    previewUrl: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-8.mp3',
  },
  {
    id: 'track-09',
    title: 'Late Reply',
    artist: 'Sample Studio',
    duration: 219,
    previewUrl: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-9.mp3',
  },
  {
    id: 'track-10',
    title: 'Open Road',
    artist: 'Sample Studio',
    duration: 248,
    previewUrl: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-10.mp3',
  },
];

export const TRENDING_TRACK_IDS = AUDIO_TRACKS.slice(0, 5).map((track) => track.id);
