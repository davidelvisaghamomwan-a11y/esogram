/**
 * Friend map — /explore/friend-map
 *
 * Friends who share their location, on a drawn map panel, with their last
 * update. No map SDK is used: the panel places each pin by its own position,
 * so it renders the same on web and on a phone. Sharing your own live location
 * is a switch.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader } from '@/components/ui/AppHeader';
import { Badge } from '@/components/ui/Card';
import { ListRow } from '@/components/ui/ListRow';
import { SPACE } from '@/lib/design';
import { mapRepo } from '@/lib/spec/repository';
import type { MapFriend } from '@/lib/spec/fixtures';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';
import { go } from '@/utils/navigation';

export default function FriendMapScreen() {
  const theme = useTheme();
  const [friends, setFriends] = useState<MapFriend[] | null>(null);
  const [me, setMe] = useState<{ place: string; sharing: boolean } | null>(null);
  const [sharing, setSharing] = useState(true);

  useEffect(() => {
    mapRepo.friends().then((data) => {
      setFriends(data.friends);
      setMe(data.me);
      setSharing(data.me.sharing);
    });
  }, []);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['bottom']}>
      <AppHeader title="Friend map" />
      {friends === null || me === null ? (
        <View style={styles.center}>
          <ActivityIndicator color={theme.accent} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <View style={[styles.map, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}>
            {friends.map((friend) => (
              <Pressable
                key={friend.id}
                onPress={() => go(`/profile/${friend.username}`)}
                accessibilityRole="button"
                accessibilityLabel={`${friend.name} in ${friend.place}`}
                style={[styles.pin, { left: `${friend.x * 100}%`, top: `${friend.y * 100}%` }]}>
                <Image source={{ uri: friend.avatar }} style={[styles.pinAvatar, { borderColor: theme.background }]} />
                <Text style={[type.caption, styles.pinLabel, { backgroundColor: theme.elevated, color: theme.text }]}>
                  {friend.place}
                </Text>
              </Pressable>
            ))}
            <View style={[styles.me, { backgroundColor: theme.accent }]}>
              <Ionicons name="location" size={16} color={theme.onAccent} />
            </View>
            <View style={[styles.mapLabel, { backgroundColor: theme.elevated }]}>
              <Text style={[type.caption, { color: theme.text }]}>You · {me.place}</Text>
            </View>
          </View>

          {sharing ? <Badge label="Sharing Live Location" tone="success" /> : <Badge label="Not sharing" />}

          <View style={[styles.group, { borderColor: theme.border }]}>
            <View style={[styles.shareRow, { borderBottomColor: theme.border }]}>
              <View style={styles.rowBody}>
                <Text style={[type.label, { color: theme.text }]}>Share live location</Text>
                <Text style={[type.caption, { color: theme.textMuted }]}>
                  Friends on this map can see where you are for the next 8 hours.
                </Text>
              </View>
              <Switch
                value={sharing}
                onValueChange={setSharing}
                accessibilityLabel="Share live location"
                trackColor={{ true: theme.accent, false: theme.border }}
                thumbColor="#FFFFFF"
              />
            </View>
            {friends.map((friend, index) => (
              <ListRow
                key={friend.id}
                title={friend.name}
                subtitle={`${friend.place} · ${friend.time}`}
                avatar={friend.avatar}
                divider={index < friends.length - 1}
                onPress={() => go(`/profile/${friend.username}`)}
              />
            ))}
          </View>

          <Text style={[type.caption, { color: theme.textMuted }]}>
            Only friends who turn on location sharing appear here. Nobody sees your exact spot,
            only the place.
          </Text>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { padding: SPACE.lg, gap: SPACE.md },
  map: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  pin: { position: 'absolute', alignItems: 'center', marginLeft: -22, marginTop: -22 },
  pinAvatar: { width: 44, height: 44, borderRadius: 22, borderWidth: 2 },
  pinLabel: {
    marginTop: 2,
    paddingHorizontal: SPACE.xs,
    borderRadius: 6,
    overflow: 'hidden',
  },
  me: {
    position: 'absolute',
    left: '44%',
    top: '54%',
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mapLabel: {
    position: 'absolute',
    left: SPACE.md,
    bottom: SPACE.md,
    borderRadius: 8,
    paddingHorizontal: SPACE.sm,
    paddingVertical: SPACE.xxs,
  },
  group: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, overflow: 'hidden' },
  shareRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.md,
    padding: SPACE.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowBody: { flex: 1, gap: SPACE.xxs },
});
