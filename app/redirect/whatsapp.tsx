/**
 * WhatsApp redirect — /redirect/whatsapp?url=
 *
 * screens.md, "WhatsApp Redirect Screen": a pass-through that opens a WhatsApp
 * group link and closes itself. If WhatsApp is not installed, the link opens
 * in the browser; a bad link closes the screen with no message.
 */
import * as Linking from 'expo-linking';
import { useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useTheme } from '@/lib/theme';
import { goBack } from '@/utils/navigation';

const HOST = 'chat.whatsapp.com';

export default function WhatsAppRedirectScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ url?: string }>();

  useEffect(() => {
    const raw = typeof params.url === 'string' ? params.url.trim() : '';
    let active = true;

    const run = async () => {
      try {
        const parsed = new URL(raw);
        if (active && parsed.protocol === 'https:' && parsed.hostname === HOST) {
          await Linking.openURL(parsed.toString());
        }
      } catch {
        // A link that is missing or not a WhatsApp link just closes.
      }
      if (active) goBack('/home');
    };

    const timer = setTimeout(() => void run(), 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [params.url]);

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <ActivityIndicator color={theme.accent} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
