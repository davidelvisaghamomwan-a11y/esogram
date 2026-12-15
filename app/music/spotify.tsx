/**
 * Spotify connection — /music/spotify
 *
 * screens.md, "Spotify Account Connection Screen" and "Spotify Web Auth Screen":
 * a web view that loads Spotify's log-in page. No WebView module is installed
 * and no Spotify app exists here, so the page is drawn from fixtures behind
 * `SPEC_STUBS.ai` and the buttons only show what would happen.
 */
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader } from '@/components/ui/AppHeader';
import { Button } from '@/components/ui/Button';
import { Badge, Card } from '@/components/ui/Card';
import { BORDER, RADIUS, SPACE } from '@/lib/design';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';
import { goBack } from '@/utils/navigation';

export default function SpotifyConnectScreen() {
  const theme = useTheme();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [answer, setAnswer] = useState<'agree' | 'cancel' | null>(null);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['bottom']}>
      <AppHeader title="Spotify" />
      <View style={styles.body}>
        <Card style={styles.card}>
          <View style={styles.titleRow}>
            <Ionicons name="musical-notes" size={24} color={theme.success} />
            <Text style={[type.h3, { color: theme.text }]}>Log in to Spotify</Text>
          </View>
          <Badge label="Stub page" />

          {answer === 'agree' ? (
            <>
              <Text style={[type.body, { color: theme.text, textAlign: 'center' }]}>
                Spotify account linked.
              </Text>
              <Button label="Back" fullWidth onPress={() => goBack('/music/search')} />
            </>
          ) : answer === 'cancel' ? (
            <>
              <Text style={[type.body, { color: theme.textMuted, textAlign: 'center' }]}>
                No Spotify account was linked.
              </Text>
              <Button label="Back" fullWidth variant="secondary" onPress={() => goBack('/music/search')} />
            </>
          ) : (
            <>
              <Text style={[type.body, { color: theme.textMuted }]}>
                Esogram wants to access your Spotify account. This includes your Spotify username
                and profile picture.
              </Text>
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="Email or username"
                placeholderTextColor={theme.textMuted}
                autoCapitalize="none"
                style={[
                  styles.input,
                  { backgroundColor: theme.input, borderColor: theme.border, color: theme.text },
                ]}
              />
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="Password"
                placeholderTextColor={theme.textMuted}
                secureTextEntry
                style={[
                  styles.input,
                  { backgroundColor: theme.input, borderColor: theme.border, color: theme.text },
                ]}
              />
              <Button label="Agree" fullWidth onPress={() => setAnswer('agree')} />
              <Button label="Cancel" fullWidth variant="secondary" onPress={() => setAnswer('cancel')} />
              <Text style={[type.caption, { color: theme.textMuted, textAlign: 'center' }]}>
                Stub: no Spotify page is loaded and nothing you type leaves this screen.
              </Text>
            </>
          )}
        </Card>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { flex: 1, justifyContent: 'center', padding: SPACE.lg },
  card: {
    borderRadius: RADIUS.lg,
    borderWidth: BORDER.hairline,
    gap: SPACE.md,
    padding: SPACE.xl,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm },
  input: {
    minHeight: SPACE.giant,
    borderRadius: RADIUS.md,
    borderWidth: BORDER.thin,
    paddingHorizontal: SPACE.md,
    ...type.body,
  },
});
