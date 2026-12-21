/**
 * Camera & microphone permission — /permissions/camera
 *
 * The app's own permission step, used by the create flow and by calls. It
 * explains first, then asks the system. A refusal shows "Open Settings", the
 * only way back on iOS or Android once the prompt is spent.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Linking from 'expo-linking';
import { Camera } from 'expo-camera';
import { requestRecordingPermissionsAsync } from 'expo-audio';
import { useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader } from '@/components/ui/AppHeader';
import { Button } from '@/components/ui/Button';
import { ListRow } from '@/components/ui/ListRow';
import { SPACE } from '@/lib/design';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';
import { goBack } from '@/utils/navigation';

export default function CameraPermissionScreen() {
  const theme = useTheme();
  const [camera, setCamera] = useState<'unknown' | 'granted' | 'denied'>('unknown');
  const [microphone, setMicrophone] = useState<'unknown' | 'granted' | 'denied'>('unknown');
  const [busy, setBusy] = useState(false);

  const ask = async () => {
    setBusy(true);
    const cameraResult = await Camera.requestCameraPermissionsAsync().catch(() => null);
    setCamera(cameraResult?.granted ? 'granted' : 'denied');
    const micResult = await requestRecordingPermissionsAsync().catch(() => null);
    setMicrophone(micResult?.granted ? 'granted' : 'denied');
    setBusy(false);
  };

  const status = (value: 'unknown' | 'granted' | 'denied') =>
    value === 'granted' ? 'Allowed' : value === 'denied' ? 'Off' : 'Not asked yet';

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['bottom']}>
      <AppHeader title="Camera and microphone" />
      <View style={styles.content}>
        <View style={[styles.hero, { backgroundColor: theme.accentSoft }]}>
          <Ionicons name="camera-reverse-outline" size={38} color={theme.accent} />
        </View>
        <Text style={[type.h2, { color: theme.text }]}>Allow camera and microphone</Text>
        <Text style={[type.body, { color: theme.textMuted }]}>
          Esogram uses the camera to take photos and videos, and the microphone to record sound
          with them. You can change this any time in your device settings.
        </Text>

        <View style={[styles.group, { borderColor: theme.border }]}>
          <ListRow
            title="Camera"
            subtitle="Photos, videos, Reels and stories"
            icon="camera-outline"
            right={
              <Text
                style={[
                  type.caption,
                  { color: camera === 'granted' ? theme.success : camera === 'denied' ? theme.danger : theme.textMuted },
                ]}>
                {status(camera)}
              </Text>
            }
          />
          <ListRow
            title="Microphone"
            subtitle="Sound for videos and voice notes"
            icon="mic-outline"
            divider={false}
            right={
              <Text
                style={[
                  type.caption,
                  {
                    color:
                      microphone === 'granted'
                        ? theme.success
                        : microphone === 'denied'
                          ? theme.danger
                          : theme.textMuted,
                  },
                ]}>
                {status(microphone)}
              </Text>
            }
          />
        </View>

        <View style={styles.actions}>
          {camera === 'denied' || microphone === 'denied' ? (
            <Button
              label="Open Settings"
              variant="secondary"
              onPress={() => {
                if (Platform.OS === 'web') void Linking.openURL('https://esogram.com/settings');
                else void Linking.openSettings();
              }}
              fullWidth
            />
          ) : null}
          <Button
            label={camera === 'granted' ? 'Done' : 'Allow'}
            onPress={() => (camera === 'granted' ? goBack('/create') : void ask())}
            loading={busy}
            fullWidth
          />
          <Button label="Not now" variant="ghost" onPress={() => goBack('/home')} fullWidth />
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: SPACE.lg, gap: SPACE.md },
  hero: {
    width: 84,
    height: 84,
    borderRadius: 42,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginVertical: SPACE.sm,
  },
  group: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, overflow: 'hidden' },
  actions: { gap: SPACE.sm, marginTop: SPACE.sm },
});
