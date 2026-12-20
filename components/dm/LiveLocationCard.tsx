/**
 * The "Sharing Live Location" card in a chat.
 *
 * It counts down by itself, so the card stays right while the thread is open
 * without a new message. The sender gets a Stop button; either person can open
 * the position in a map.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useTheme } from '@/lib/theme';
import type { DmMessage } from '@/lib/dmData';
import { mapLink } from '@/lib/dm/liveLocation';

type Props = {
  message: DmMessage;
  mine: boolean;
  onStop?: () => void;
};

export function LiveLocationCard({ message, mine, onStop }: Props) {
  const theme = useTheme();
  const [now, setNow] = useState(() => Date.now());

  // The minutes left change without a new render from the store.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 20_000);
    return () => clearInterval(timer);
  }, []);

  const until = message.liveUntil ? new Date(message.liveUntil).getTime() : 0;
  const active = !message.liveStopped && until > now;
  const minutesLeft = Math.max(0, Math.ceil((until - now) / 60_000));
  const updatedAt = message.liveUpdatedAt ? new Date(message.liveUpdatedAt).getTime() : 0;
  const updatedMinutes = updatedAt ? Math.max(0, Math.floor((now - updatedAt) / 60_000)) : 0;
  const hasPosition = typeof message.latitude === 'number' && typeof message.longitude === 'number';

  const status = active
    ? `${minutesLeft} min left${updatedAt ? ` · updated ${updatedMinutes < 1 ? 'just now' : `${updatedMinutes}m ago`}` : ''}`
    : message.liveStopped
      ? 'Sharing stopped'
      : 'This share has ended';

  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={styles.head}>
        <View style={[styles.dot, { backgroundColor: active ? theme.accent : theme.textMuted }]} />
        <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
          {active ? 'Sharing Live Location' : 'Live Location'}
        </Text>
      </View>

      <Text style={[styles.sub, { color: theme.textMuted }]} numberOfLines={2}>
        {status}
      </Text>

      <View style={styles.actions}>
        {hasPosition ? (
          <Pressable
            onPress={() => void Linking.openURL(mapLink(message.latitude!, message.longitude!))}
            style={styles.action}
            accessibilityRole="button"
            accessibilityLabel="Open the shared location in a map">
            <Ionicons name="map-outline" size={16} color={theme.accent} />
            <Text style={[styles.actionText, { color: theme.accent }]}>Open map</Text>
          </Pressable>
        ) : null}
        {mine && active && onStop ? (
          <Pressable
            onPress={onStop}
            style={styles.action}
            accessibilityRole="button"
            accessibilityLabel="Stop sharing your live location">
            <Text style={[styles.actionText, { color: theme.danger ?? theme.textMuted }]}>Stop sharing</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, padding: 12, gap: 4, minWidth: 210 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  title: { fontSize: 14, fontWeight: '700' },
  sub: { fontSize: 11 },
  actions: { flexDirection: 'row', gap: 16, marginTop: 6 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 28 },
  actionText: { fontSize: 12, fontWeight: '600' },
});
