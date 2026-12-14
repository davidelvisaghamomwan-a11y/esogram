/**
 * Camera & microphone permission dialog — /browser/permission?site=
 *
 * The spec's in-browser dialog: the site asks for camera and microphone, and
 * the user picks Allow or Block. The choice is kept for this screen only; no
 * device permission is requested here, because this is the web page's dialog,
 * not the app's.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader } from '@/components/ui/AppHeader';
import { Button } from '@/components/ui/Button';
import { SPACE } from '@/lib/design';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';
import { go } from '@/utils/navigation';

export default function BrowserPermissionScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ site?: string }>();
  const site = typeof params.site === 'string' ? params.site : 'meet.google.com';
  const [answer, setAnswer] = useState<'allow' | 'block' | null>(null);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['bottom']}>
      <AppHeader title="Permission request" />
      <View style={styles.body}>
        <View style={[styles.dialog, { backgroundColor: theme.elevated, borderColor: theme.border }]}>
          <View style={[styles.iconWrap, { backgroundColor: theme.accentSoft }]}>
            <Ionicons name="videocam-outline" size={26} color={theme.accent} />
          </View>
          <Text style={[type.h3, { color: theme.text, textAlign: 'center' }]}>
            {`“${site}” wants to use your device's camera and microphone.`}
          </Text>

          {answer ? (
            <Text style={[type.caption, { color: theme.textMuted, textAlign: 'center' }]}>
              {answer === 'allow'
                ? `${site} can use the camera and microphone while you are on this page.`
                : `${site} is blocked. You can change this in Browser settings.`}
            </Text>
          ) : (
            <Text style={[type.caption, { color: theme.textMuted, textAlign: 'center' }]}>
              The site uses them for the call on this page.
            </Text>
          )}

          <View style={styles.actions}>
            <Button label="Block" variant="secondary" onPress={() => setAnswer('block')} fullWidth />
            <Button label="Allow" onPress={() => setAnswer('allow')} fullWidth />
          </View>
        </View>

        <Button
          label="Browser settings"
          variant="ghost"
          onPress={() => go('/browser/settings')}
          fullWidth
        />
        <Button label="Back to page" variant="ghost" onPress={() => go('/browser')} fullWidth />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { flex: 1, padding: SPACE.lg, gap: SPACE.md, justifyContent: 'center' },
  dialog: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 16,
    padding: SPACE.xl,
    gap: SPACE.md,
    alignItems: 'center',
  },
  iconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: { alignSelf: 'stretch', gap: SPACE.sm, marginTop: SPACE.xs },
});
