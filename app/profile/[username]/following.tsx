/**
 * Following — /profile/:username/following
 *
 * Deep link: instaclone://profile/alex_travels/following
 *
 * Row tap opens that profile. Unfollow removes the edge (DELETE /follow) after
 * a confirmation.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, FlatList, Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useProfileStore } from '@/store/profileStore';
import { Empty, Notice, PrimaryButton, ScreenHeader, useNotice } from '@/components/profile/ui';
import { go } from '@/utils/navigation';
import { VerifiedBadge } from '@/components/verified/VerifiedBadge';

export default function FollowingScreen() {
  const { username: raw } = useLocalSearchParams<{ username?: string }>();
  const theme = useTheme();
  const { gutter } = useLayout();
  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const following = useProfileStore((state) => state.following);
  const toggleFollow = useProfileStore((state) => state.toggleFollow);
  const { notice, show } = useNotice();
  const [query, setQuery] = useState('');

  const username = typeof raw === 'string' && raw ? raw : me;
  const isMe = username === me;

  const rows = useMemo(() => {
    const handles = following[username] ?? [];
    const needle = query.trim().toLowerCase();
    return handles
      .filter((handle) => !needle || handle.toLowerCase().includes(needle) || users[handle]?.displayName.toLowerCase().includes(needle))
      .map((handle) => users[handle])
      .filter(Boolean);
  }, [users, following, username, query]);

  const onUnfollow = (handle: string) => {
    Alert.alert(`Unfollow @${handle}?`, undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Unfollow',
        style: 'destructive',
        onPress: () => {
          if (isMe) {
            toggleFollow(handle);
            show(`Unfollowed @${handle}`);
          } else {
            // Another profile's list can only change from that account.
            show(`Open @${username} to manage this list.`);
          }
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <ScreenHeader title="Following" subtitle={`@${username}`} />
      <View style={[styles.searchWrap, { borderColor: theme.border, backgroundColor: theme.surface }]}>
        <Ionicons name="search" size={18} color={theme.textMuted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search following"
          placeholderTextColor={theme.textMuted}
          style={[styles.search, { color: theme.text }]}
          autoCapitalize="none"
          autoCorrect={false}
        />
      </View>

      <FlatList
        data={rows}
        keyExtractor={(item) => item.username}
        contentContainerStyle={{ paddingHorizontal: gutter, paddingBottom: 32 }}
        ListEmptyComponent={<Empty text={query ? 'No accounts match that search.' : 'Not following anyone yet.'} />}
        renderItem={({ item }) => (
          <View style={[styles.row, { borderBottomColor: theme.border }]}>
            <Pressable
              onPress={() => go(`/profile/${item.username}`)}
              style={styles.person}
              accessibilityRole="button"
              accessibilityLabel={`Open ${item.username}`}>
              <Image source={{ uri: item.avatar }} style={styles.avatar} />
              <View style={styles.personText}>
                <View style={styles.handleRow}>
                  <Text style={[styles.handle, { color: theme.text }]} numberOfLines={1}>
                    {item.username}
                  </Text>
                  <VerifiedBadge
                    username={item.username}
                    isVerified={Boolean(item.isVerified)}
                    showUsername={false}
                    size={13}
                  />
                </View>
                <Text style={[styles.name, { color: theme.textMuted }]} numberOfLines={1}>
                  {item.displayName}
                </Text>
              </View>
            </Pressable>
            <PrimaryButton label="Unfollow" variant="secondary" compact onPress={() => onUnfollow(item.username)} />
          </View>
        )}
      />
      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    margin: 12,
    paddingHorizontal: 12,
    minHeight: 44,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  search: { flex: 1, fontSize: 14, paddingVertical: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  person: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 48, height: 48, borderRadius: 24 },
  personText: { flex: 1 },
  handleRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  handle: { fontSize: 14, fontWeight: '700', flexShrink: 1 },
  name: { fontSize: 12, marginTop: 2 },
});
