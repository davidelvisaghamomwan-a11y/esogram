/**
 * Location settings — /settings/location
 *
 * Two switches, both off unless the user turns them on:
 *   Add Location to Posts by Default: fills the Create location row with the
 *   last known place, but never attaches it silently.
 *   Show Location in Story: allows the place sticker in the story editor.
 *
 * The privacy note states the rule plainly: Instagram does not add a location
 * without a person's choice.
 */
import * as Linking from 'expo-linking';
import { Alert } from 'react-native';
import {
  SectionHeader,
  SettingsGroup,
  SettingsNote,
  SettingsScreen,
  SettingsRow,
  SettingsToggleRow,
} from '@/components/settings/ui';
import { useLocationStore } from '@/store/locationStore';

export default function LocationSettingsScreen() {
  const addByDefault = useLocationStore((state) => state.addByDefault);
  const showInStory = useLocationStore((state) => state.showInStory);
  const setAddByDefault = useLocationStore((state) => state.setAddByDefault);
  const setShowInStory = useLocationStore((state) => state.setShowInStory);

  return (
    <SettingsScreen title="Location">
      <SectionHeader title="Location preferences" />
      <SettingsGroup footer="A place is never added without your choice. You pick it on each post, or use the current location button.">
        <SettingsToggleRow
          title="Add Location to Posts by Default"
          subtitle="Suggest your last-known place in Create"
          icon="location-outline"
          value={addByDefault}
          onChange={(value) => {
            if (value) {
              Alert.alert(
                'Suggest a place on new posts?',
                'The location row will show your last-known place. You still choose whether to keep it.',
                [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Turn on', onPress: () => setAddByDefault(true) },
                ]
              );
              return;
            }
            setAddByDefault(false);
          }}
        />
        <SettingsToggleRow
          title="Show Location in Story"
          subtitle="Allow the place sticker in the story editor"
          icon="map-outline"
          value={showInStory}
          onChange={setShowInStory}
        />
      </SettingsGroup>

      <SettingsNote
        icon="shield-checkmark-outline"
        text="Location is private by default. A post shows a place only after you tap Add location. If access is off, Settings → Apps → Location can turn it back on."
      />

      <SettingsGroup footer="Open the system settings for this app to change location permission.">
        <SettingsRow
          title="Device location access"
          subtitle="Managed by your phone or browser"
          icon="navigate-outline"
          onPress={() => {
            Linking.openSettings().catch(() => {});
          }}
        />
      </SettingsGroup>
    </SettingsScreen>
  );
}
