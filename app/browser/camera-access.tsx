/**
 * Camera permission explainer (browser) — /browser/camera-access
 *
 * Shown before the system dialog, as the spec asks: it says why the in-app
 * browser needs the camera, then opens the system prompt with `expo-camera`.
 * A refused permission keeps "Open Settings", which opens the app settings.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Linking from 'expo-linking';
import { Camera } from 'expo-camera';
import { useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader } from '@/components/ui/AppHeader';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { SPACE } from '@/lib/design';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';
import { go } from '@/utils/navigation';

const REASONS = [
  { icon: 'videocam-outline' as const, text: 'Join video calls on a website without leaving the app.' },
  { icon: 'qr-code-outline' as const, text: 'Scan a code on a page, such as a ticket or a link.' },
  { icon: 'lock-closed-outline' as const, text: 'The site gets the camera only while you are on that page.' },
];

export default function BrowserCameraAccessScreen() {
  const theme = useTheme();
  const [state, setState] = useState<'idle' | 'denied' | 'granted'>('idle');

  const ask = async () => {
    const result = await Camera.requestCameraPermissionsAsync();
    setState(result.granted ? 'granted' : 'denied');
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['bottom']}>
      <AppHeader title="Camera access" />
      <View style={styles.content}>
        <View style={[styles.hero, { backgroundColor: theme.accentSoft }]}>
          <Ionicons name="camera-outline" size={40} color={theme.accent} />
        </View>
        <Text style={[type.h2, { color: theme.text }]}>Allow camera access in the browser</Text>
        <Text style={[type.body, { color: theme.textMuted }]}>
          Some websites need your camera. Esogram asks before any page can use it. You can turn it
          off again in your settings at any time.
        </Text>

        {REASONS.map((reason) => (
          <Card key={reason.text} flat style={styles.reason}>
            <Ionicons name={reason.icon} size={20} color={theme.text} />
            <Text style={[type.body, { color: theme.text, flex: 1 }]}>{reason.text}</Text>
          </Card>
        ))}

        {state === 'denied' ? (
          <Text style={[type.caption, { color: theme.danger }]}>
            Camera access is off. Open Settings to turn it on.
          </Text>
        ) : null}
        {state === 'granted' ? (
          <Text style={[type.caption, { color: theme.success }]}>Camera access is on.</Text>
        ) : null}

        <View style={styles.actions}>
          {state === 'denied' || state === 'granted' ? (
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
          <Button label="Continue" onPress={() => void ask()} fullWidth />
          <Button label="Not now" variant="ghost" onPress={() => go('/browser')} fullWidth />
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: SPACE.lg, gap: SPACE.md },
  hero: {
    width: 88,
    height: 88,
    borderRadius: 44,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginVertical: SPACE.sm,
  },
  reason: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md },
  actions: { gap: SPACE.sm, marginTop: SPACE.sm },
});
