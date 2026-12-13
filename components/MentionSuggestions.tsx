/**
 * The @mention suggestion sheet.
 *
 * One component for the three places a handle can be typed: a comment, a reply
 * and a caption. It sits above the text field, lists the people whose handle
 * matches the words after the @, and the first row is highlighted because a tap
 * there is the common choice.
 *
 * The list comes from the profile store, so the same names appear everywhere in
 * the app. People who follow you come first: they are the likely target.
 */
import { useMemo } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { EsogramAvatar } from '@/components/EsogramAvatar';
import { useTheme } from '@/lib/theme';
import { useProfileStore } from '@/store/profileStore';

export function MentionSuggestions({
  visible,
  mentionQuery,
  onSelectUser,
}: {
  visible: boolean;
  /** Letters typed after the @, without the @. Empty lists everyone. */
  mentionQuery: string;
  /** A tap sends the handle without the @. */
  onSelectUser: (username: string) => void;
}) {
  const theme = useTheme();
  const users = useProfileStore((state) => state.users);
  const me = useProfileStore((state) => state.me);
  const following = useProfileStore((state) => state.following);

  const rows = useMemo(() => {
    const needle = mentionQuery.trim().toLowerCase();
    return Object.values(users)
      .filter((user) => user.username !== me)
      .filter(
        (user) => needle.length === 0 || user.username.toLowerCase().includes(needle)
      )
      .sort((a, b) => {
        const aFollowsMe = following[a.username]?.includes(me) ? 0 : 1;
        const bFollowsMe = following[b.username]?.includes(me) ? 0 : 1;
        return aFollowsMe - bFollowsMe;
      })
      .slice(0, 5);
  }, [following, me, mentionQuery, users]);

  if (!visible) return null;

  return (
    <View
      style={[styles.sheet, { backgroundColor: theme.surface, borderColor: theme.border }]}
      accessibilityLabel="Mention suggestions">
      <Text style={[styles.title, { color: theme.textMuted }]}>Suggestions</Text>
      {rows.length === 0 ? (
        <Text style={[styles.empty, { color: theme.textMuted }]}>
          No one has that handle.
        </Text>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(item) => item.username}
          keyboardShouldPersistTaps="handled"
          style={styles.list}
          renderItem={({ item, index }) => (
            <Pressable
              onPress={() => onSelectUser(item.username)}
              style={[
                styles.row,
                // The first row is where the thumb lands, so it reads as chosen.
                index === 0 ? { backgroundColor: theme.accentSoft } : null,
              ]}
              accessibilityRole="button"
              accessibilityLabel={`Mention ${item.username}, ${item.displayName}`}>
              <EsogramAvatar imageUrl={item.avatar} username={item.username} size={40} />
              <View style={styles.rowBody}>
                <Text style={[styles.handle, { color: theme.accent }]} numberOfLines={1}>
                  @{item.username}
                </Text>
                <Text style={[styles.name, { color: theme.textMuted }]} numberOfLines={1}>
                  {item.displayName}
                  {following[item.username]?.includes(me) ? ' · Follows you' : ''}
                </Text>
              </View>
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: StyleSheet.hairlineWidth,
    padding: 16,
    marginHorizontal: 8,
    marginBottom: 6,
  },
  title: { fontSize: 15, marginBottom: 8 },
  list: { maxHeight: 280 },
  empty: { fontSize: 15, paddingVertical: 12 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: 12,
    minHeight: 56,
  },
  rowBody: { flex: 1, minWidth: 0 },
  handle: { fontSize: 16, fontWeight: '700' },
  name: { fontSize: 15, marginTop: 2 },
});
