/**
 * Story weather sticker — /story/weather-sticker (new Story flow, MAIN).
 *
 * Opened from the Weather sticker in the Sticker Tray. The old weather sticker
 * flow is replaced by the new StoryWeatherSticker screen: empty user photo
 * placeholder, sky blue #38BDF8 weather sticker preview, location row with city
 * search, Sunny / Cloudy / Rainy style pills, and a sky blue Done button.
 */
import StoryWeatherSticker from '@/src/screens/StoryWeatherSticker';

export default function StoryWeatherStickerRoute() {
  return <StoryWeatherSticker />;
}
