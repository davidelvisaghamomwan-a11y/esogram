/**
 * New message — esogram://direct/new
 *
 * Pick one person for a chat, or several for a group. `?to=username` preselects
 * a person, so a "Message" button elsewhere can jump straight here.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { searchAll, type SearchUser } from '@/lib/api';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useProfileStore } from '@/store/profileStore';
import { EmptyDm, PersonAvatar } from '@/components/dm/ui';
import { go, goBack, goReplace } from '@/utils/navigation';
import { VerifiedBadge } from '@/components/verified/VerifiedBadge';

export default function NewMessageScreen() {
  const params = useLocalSearchParams<{ to?: string }>();
  const theme = useTheme();
  const { gutter, safeBottom } = useLayout();
  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const blocked = useProfileStore((state) => state.blocked);
  const following = useProfileStore((state) => state.following);

  const preselected = typeof params.to === 'string' ? params.to : '';
  const [selected, setSelected] = useState<string[]>(
    preselected && users[preselected] ? [preselected] : []
  );
  const [term, setTerm] = useState('');
  const [remotePeople, setRemotePeople] = useState<SearchUser[]>([]);
  const [searchError, setSearchError] = useState('');
  useEffect(() => {
    const query = term.trim();
    if (!query) { setRemotePeople([]); setSearchError(''); return; }
    let active = true;
    const timer = setTimeout(() => {
      void searchAll(query).then((result) => { if (active) { setRemotePeople(result.users); setSearchError(''); } }).catch(() => { if (active) { setRemotePeople([]); setSearchError('Could not search people. Try again.'); } });
    }, 400);
    return () => { active = false; clearTimeout(timer); };
  }, [term]);

  const people = useMemo(() => {
    const query = term.trim().toLowerCase();
    const all = new Map(Object.values(users).map((user) => [user.username, user]));
    for (const user of remotePeople) {
      if (!all.has(user.username)) all.set(user.username, { id: user.id, username: user.username, displayName: user.displayName, avatar: typeof user.avatar === 'string' ? user.avatar : '', bio: '', website: null, pronouns: '', gender: '', isPrivate: false, isVerified: false, links: [] });
    }
    return [...all.values()]
      .filter(
        (user) =>
          user.username !== me &&
          !blocked.includes(user.username) &&
          (!query ||
            user.username.toLowerCase().includes(query) ||
            user.displayName.toLowerCase().includes(query))
      )
      .sort((a, b) => Number(b.isVerified) - Number(a.isVerified));
  }, [blocked, me, remotePeople, term, users]);

  const suggested = useMemo(
    () => (following[me] ?? []).filter((username) => users[username] && !blocked.includes(username)),
    [blocked, following, me, users]
  );

  const toggle = (username: string) =>
    setSelected((current) =>
      current.includes(username)
        ? current.filter((item) => item !== username)
        : [...current, username]
    );

  const next = () => {
    if (selected.length === 0) return;
    if (selected.length === 1) {
      goReplace(`/direct/${encodeURIComponent(selected[0])}`);
      return;
    }
    go(`/direct/group/create?members=${encodeURIComponent(selected.join(','))}`);
  };

  const openChat = (username: string) => {
    go(`/direct/${encodeURIComponent(username)}`);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={styles.header}>
        <Pressable
          onPress={() => goBack('/direct/inbox')}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Close">
          <Ionicons name="close" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>New message</Text>
        <Pressable
          onPress={next}
          disabled={selected.length === 0}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Next">
          <Text
            style={[
              styles.next,
              { color: selected.length ? theme.accent : theme.textMuted },
            ]}>
            {selected.length > 1 ? 'Next' : 'Chat'}
          </Text>
        </Pressable>
      </View>

      <View style={[styles.toRow, { borderBottomColor: theme.border, paddingHorizontal: gutter }]}>
        <Text style={[styles.toLabel, { color: theme.text }]}>To:</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {selected.map((username) => (
            <Pressable
              key={username}
              onPress={() => toggle(username)}
              style={[styles.chip, { backgroundColor: theme.dmInput }]}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${username}`}>
              <PersonAvatar username={username} size={22} />
              <Text style={[styles.chipText, { color: theme.text }]}>{username}</Text>
              <Ionicons name="close" size={13} color={theme.textMuted} />
            </Pressable>
          ))}
          <TextInput
            value={term}
            onChangeText={setTerm}
            placeholder={selected.length ? '' : 'Search people'}
            placeholderTextColor={theme.textMuted}
            style={[styles.input, { color: theme.text }]}
            autoCapitalize="none"
            autoCorrect={false}
          />
        </ScrollView>
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: safeBottom + 30 }}
        showsVerticalScrollIndicator={false}>
        {!term.trim() && selected.length === 0 ? (
          <Text style={[styles.section, { color: theme.textMuted }]}>Suggested</Text>
        ) : null}

        {searchError ? <Text style={[styles.section, { color: theme.danger }]}>{searchError}</Text> : null}
        {people.length === 0 ? (
          <EmptyDm icon="person-outline" title="No people found" text="Try the exact username." />
        ) : (
          people.map((user) => {
            const active = selected.includes(user.username);
            const isSuggested = suggested.includes(user.username);
            return (
              <Pressable
                key={user.username}
                onPress={() => toggle(user.username)}
                onLongPress={() => openChat(user.username)}
                style={[styles.row, { paddingHorizontal: gutter }]}
                accessibilityRole="button"
                accessibilityLabel={`${active ? 'Remove' : 'Choose'} ${user.username}`}>
                <PersonAvatar username={user.username} size={52} />
                <View style={{ flex: 1 }}>
                  <View style={styles.nameRow}>
                    <Text style={[styles.name, { color: theme.text }]}>{user.username}</Text>
                    {user.isVerified ? (
                      <VerifiedBadge
                        username={user.username}
                        isVerified={Boolean(user.isVerified)}
                        showUsername={false}
                        size={13}
                      />
                    ) : null}
                  </View>
                  <Text style={[styles.sub, { color: theme.textMuted }]} numberOfLines={1}>
                    {user.displayName}
                    {isSuggested ? ' · You follow' : ''}
                  </Text>
                </View>
                <View
                  style={[
                    styles.circle,
                    {
                      borderColor: active ? theme.accent : theme.border,
                      backgroundColor: active ? theme.accent : 'transparent',
                    },
                  ]}>
                  {active ? <Ionicons name="checkmark" size={16} color={theme.onAccent} /> : null}
                </View>
              </Pressable>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingHorizontal: 4 },
  iconButton: { minWidth: 56, height: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  title: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700' },
  next: { fontSize: 14, fontWeight: '700' },
  toRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: 8,
  },
  toLabel: { fontSize: 15, fontWeight: '600' },
  chips: { alignItems: 'center', gap: 6, flexGrow: 1 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 14,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  chipText: { fontSize: 12, fontWeight: '600' },
  input: { minWidth: 120, fontSize: 15, paddingVertical: 8 },
  section: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6, padding: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 66 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  name: { fontSize: 14, fontWeight: '600' },
  sub: { fontSize: 13, marginTop: 2 },
  circle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
