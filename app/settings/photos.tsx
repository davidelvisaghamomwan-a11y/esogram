/**
 * Photo settings — /settings/photos
 *
 * Deep link: instaclone://settings/photos
 *
 *   - High Quality Upload: keep the original file instead of downscaling.
 *   - Auto Alt Text: generate a description when a photo has none.
 *   - Hide Like Counts: the same switch as Settings → Privacy. It lives in
 *     `settingsStore`, so the feed and the profile never disagree.
 */
import { useFeedPhotoStore } from '@/store/feedPhotoStore';
import { useSettingsStore } from '@/store/settingsStore';
import {
  SectionHeader,
  SettingsGroup,
  SettingsNote,
  SettingsScreen,
  SettingsToggleRow,
} from '@/components/settings/ui';

export default function PhotoSettingsScreen() {
  const highQualityUpload = useFeedPhotoStore((state) => state.highQualityUpload);
  const autoAltText = useFeedPhotoStore((state) => state.autoAltText);
  const setHighQualityUpload = useFeedPhotoStore((state) => state.setHighQualityUpload);
  const setAutoAltText = useFeedPhotoStore((state) => state.setAutoAltText);
  const hideLikeCounts = useSettingsStore((state) => state.hideLikeCounts);
  const updateSetting = useSettingsStore((state) => state.updateSetting);

  return (
    <SettingsScreen title="Photos">
      <SectionHeader title="Upload" />
      <SettingsGroup footer="High quality keeps the original pixels. It uses more data when you upload.">
        <SettingsToggleRow
          title="Upload in high quality"
          subtitle="Keep the full resolution of each photo."
          icon="image-outline"
          value={highQualityUpload}
          onChange={setHighQualityUpload}
        />
        <SettingsToggleRow
          title="Auto-generate alt text"
          subtitle="Write a description for a photo that has none."
          icon="text-outline"
          value={autoAltText}
          onChange={setAutoAltText}
        />
      </SettingsGroup>

      <SectionHeader title="In the feed" />
      <SettingsGroup>
        <SettingsToggleRow
          title="Hide like counts"
          subtitle="Hide the number of likes on every post."
          icon="heart-outline"
          value={hideLikeCounts}
          onChange={(value) => updateSetting('hideLikeCounts', value)}
        />
      </SettingsGroup>

      <SettingsNote
        text="A photo keeps its own 1:1 or 4:5 shape. A carousel shows dots and a 1/4 counter."
        icon="images-outline"
      />
      <SettingsNote
        text="Long press a photo to read its alt text. A long press is also how a screen reader finds the description."
        icon="accessibility-outline"
      />
    </SettingsScreen>
  );
}
