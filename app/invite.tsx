/**
 * Invite a Friend — /invite?name=
 *
 * screens.md, "Invite from Instagram": one card with the invite message and
 * the link, plus Send Invite and Copy Link.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader } from '@/components/ui/AppHeader';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { BORDER, RADIUS, SPACE } from '@/lib/design';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';
import { goBack } from '@/utils/navigation';

const LINK = 'https://esogram.com/yourname/?r=nametag';

export default function InviteFriendScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ name?: string }>();
  const name = typeof params.name === 'string' && params.name ? params.name : 'Maria Lopez';
  const [notice, setNotice] = useState('');
  const message = `Hey ${name}, join me on Esogram! Here's my link: ${LINK}`;

  const send = () => {
    void Share.share({ message }).catch(() => setNotice('Could not open the share sheet.'));
  };

  const copy = async () => {
    try {
      await Clipboard.setStringAsync(LINK);
      setNotice('Link copied');
    } catch {
      setNotice('Could not copy the link.');
    }
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['bottom']}>
      <AppHeader title="Invite a Friend" />
      <View style={styles.body}>
        <Card style={styles.card}>
          <View style={[styles.iconCircle, { backgroundColor: theme.accentSoft }]}>
            <Ionicons name="paper-plane-outline" size={30} color={theme.accent} />
          </View>
          <Text style={[type.h3, { color: theme.text, textAlign: 'center' }]}>{name}</Text>
          <Text style={[type.body, { color: theme.textMuted, textAlign: 'center' }]}>
            {message}
          </Text>
          <View style={[styles.linkBox, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}>
            <Ionicons name="link-outline" size={18} color={theme.textMuted} />
            <Text style={[type.caption, { color: theme.textMuted, flex: 1 }]} numberOfLines={1}>
              {LINK}
            </Text>
          </View>

          <Button label="Send Invite" fullWidth icon="share-outline" onPress={send} />
          <Button label="Copy Link" fullWidth variant="secondary" icon="copy-outline" onPress={copy} />
          <Button label="Not now" fullWidth variant="ghost" onPress={() => goBack('/follow/invite')} />
          {notice ? (
            <Text style={[type.caption, { color: theme.success, textAlign: 'center' }]}>
              {notice}
            </Text>
          ) : null}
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
    alignItems: 'center',
    gap: SPACE.md,
    padding: SPACE.xl,
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  linkBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.sm,
    alignSelf: 'stretch',
    padding: SPACE.md,
    borderRadius: RADIUS.md,
    borderWidth: BORDER.thin,
  },
});
