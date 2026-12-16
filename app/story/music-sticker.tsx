/**
 * Story music sticker — /story/music-sticker (new Story flow, MAIN).
 *
 * Opened from the Music sticker in the Sticker Tray. The old music sticker
 * flow is replaced by the new StoryMusicSticker screen: empty user photo
 * placeholder, red #EF4444 music sticker preview, search for a song, real
 * Audius list with 15-second previews, duration + lyrics style options, and
 * red Done button.
 */
import StoryMusicSticker from '@/src/screens/StoryMusicSticker';

export default function StoryMusicStickerRoute() {
  return <StoryMusicSticker />;
}
