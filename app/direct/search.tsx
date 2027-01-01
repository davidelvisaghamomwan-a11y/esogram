/**
 * Search messages — esogram://direct/search
 *
 * Search is at the top of the inbox because finding one person fast is the
 * main job of a DM list. This screen searches conversations, people and the
 * text inside your threads, and keeps the last searches as chips.
 */
import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { sortThreads, summarizeThread, useDmStore } from '@/store/dmStore';
import { useProfileStore } from '@/store/profileStore';
import { previewOf } from '@/lib/dm/format';
import { EmptyDm, PersonAvatar } from '@/components/dm/ui';
import { ThreadRow } from '@/components/dm/ThreadRow';
import { go, goBack } from '@/utils/navigation';

export default function DmSearchScreen() {
  const theme = useTheme();
  const { gutter, safeBottom } = useLayout();
  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const blocked = useProfileStore((state) => state.blocked);
  const following = useProfileStore((state) => state.following);
  const threads = useDmStore((state) => state.threads);
  const messages = useDmStore((state) => state.messages);
  const recentSearches = useDmStore((state) => state.recentSearches);
  const addRecentSearch = useDmStore((state) => state.addRecentSearch);
  const clearRecentSearches = useDmStore((state) => state.clearRecentSearches);

  const [term, setTerm] = useState('');
  const query = term.trim().toLowerCase();

  const results = useMemo(() => {
    if (!query) return { threadRows: [], people: [], hits: [] };
    const threadRows = sortThreads(
      threads.filter((thread) => {
        if ((thread.request && thread.requestIncoming !== false) || thread.blocked) return false;
        const summary = summarizeThread({ messages }, thread);
        return summary.name.toLowerCase().includes(query);
      })
    ).map((thread) => summarizeThread({ messages }, thread));

    const people = Object.values(users).filter(
      (user) =>
        user.username !== me &&
        !blocked.includes(user.username) &&
        (user.username.toLowerCase().includes(query) ||
          user.displayName.toLowerCase().includes(query))
    );

    const hits = threads
      .filter((thread) => !(thread.request && thread.requestIncoming !== false))
      .flatMap((thread) =>
        (messages[thread.id] ?? [])
          .filter((message) => previewOf(message).toLowerCase().includes(query))
          .slice(-4)
          .map((message) => ({ thread, message }))
      )
      .slice(0, 12);

    return { threadRows, people, hits };
  }, [blocked, me, messages, query, threads, users]);

  const suggestions = (following[me] ?? [])
    .filter((username) => users[username] && !blocked.includes(username))
    .slice(0, 6);

  const openUser = (username: string) => {
    addRecentSearch(username);
    go(`/direct/${username}`);
  };

  const runRecent = (value: string) => {
    setTerm(value);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={styles.header}>
        <Pressable
          onPress={() => goBack('/direct/inbox')}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <View style={[styles.searchBox, { backgroundColor: theme.dmInput }]}>
          <Ionicons name="search" size={18} color={theme.textMuted} />
          <TextInput
            value={term}
            onChangeText={setTerm}
            placeholder="Search"
            placeholderTextColor={theme.textMuted}
            style={[styles.input, { color: theme.text }]}
            autoFocus
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
          />
          {term ? (
            <Pressable
              onPress={() => setTerm('')}
              accessibilityRole="button"
              accessibilityLabel="Clear search">
              <Ionicons name="close-circle" size={18} color={theme.textMuted} />
            </Pressable>
          ) : null}
        </View>
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: gutter, paddingBottom: safeBottom + 32 }}>
        {!query ? (
          <>
            <View style={styles.sectionRow}>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>Recent</Text>
              {recentSearches.length ? (
                <Pressable onPress={clearRecentSearches} accessibilityRole="button">
                  <Text style={[styles.clear, { color: theme.accent }]}>Clear all</Text>
                </Pressable>
              ) : null}
            </View>
            {recentSearches.length ? (
              recentSearches.map((value) => (
                <Pressable
                  key={value}
                  onPress={() => runRecent(value)}
                  style={[styles.recentRow, { borderBottomColor: theme.border }]}
                  accessibilityRole="button">
                  <Ionicons name="time-outline" size={20} color={theme.textMuted} />
                  <Text style={[styles.recentText, { color: theme.text }]} numberOfLines={1}>
                    {value}
                  </Text>
                  <Ionicons name="arrow-up-outline" size={16} color={theme.textMuted} style={{ transform: [{ rotate: '45deg' }] }} />
                </Pressable>
              ))
            ) : (
              <Text style={[styles.hint, { color: theme.textMuted }]}>No recent searches.</Text>
            )}

            <Text style={[styles.sectionTitle, styles.sectionTop, { color: theme.text }]}>
              Suggested
            </Text>
            {suggestions.map((username) => (
              <Pressable
                key={username}
                onPress={() => openUser(username)}
                style={[styles.personRow, { borderBottomColor: theme.border }]}
                accessibilityRole="button"
                accessibilityLabel={`Message ${username}`}>
                <PersonAvatar username={username} size={48} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.personName, { color: theme.text }]}>{username}</Text>
                  <Text style={[styles.personSub, { color: theme.textMuted }]}>
                    {users[username]?.displayName}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
              </Pressable>
            ))}
            <Pressable
              onPress={() => go('/direct/new')}
              style={[styles.newRow, { borderColor: theme.border }]}
              accessibilityRole="button">
              <View style={[styles.newIcon, { backgroundColor: theme.dmInput }]}>
                <Ionicons name="create-outline" size={20} color={theme.text} />
              </View>
              <Text style={[styles.personName, { color: theme.text }]}>New message</Text>
            </Pressable>
          </>
        ) : (
          <>
            {results.people.map((user) => (
              <Pressable
                key={user.username}
                onPress={() => openUser(user.username)}
                style={[styles.personRow, { borderBottomColor: theme.border }]}
                accessibilityRole="button">
                <PersonAvatar username={user.username} size={48} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.personName, { color: theme.text }]}>{user.username}</Text>
                  <Text style={[styles.personSub, { color: theme.textMuted }]}>{user.displayName}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
              </Pressable>
            ))}

            {results.threadRows.map((summary) => (
              <ThreadRow
                key={summary.thread.id}
                summary={summary}
                onPress={() => {
                  addRecentSearch(summary.name);
                  go(`/direct/t/${summary.thread.id}`);
                }}
              />
            ))}

            {results.hits.length ? (
              <>
                <Text style={[styles.sectionTitle, styles.sectionTop, { color: theme.text }]}>
                  Messages
                </Text>
                {results.hits.map(({ thread, message }) => {
                  const summary = summarizeThread({ messages }, thread);
                  return (
                    <Pressable
                      key={`${thread.id}-${message.id}`}
                      onPress={() => go(`/direct/t/${thread.id}`)}
                      style={[styles.hitRow, { borderBottomColor: theme.border }]}
                      accessibilityRole="button">
                      <PersonAvatar
                        username={summary.other ?? message.senderId}
                        size={40}
                      />
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.personName, { color: theme.text }]} numberOfLines={1}>
                          {summary.name}
                        </Text>
                        <Text style={[styles.personSub, { color: theme.textMuted }]} numberOfLines={1}>
                          {message.senderId === me ? 'You: ' : ''}
                          {previewOf(message)}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </>
            ) : null}

            {!results.people.length && !results.threadRows.length && !results.hits.length ? (
              <EmptyDm
                icon="search-outline"
                title={`No results for “${term.trim()}”`}
                text="Try a username, a group name or a word from a message."
              />
            ) : null}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingRight: 16, minHeight: 52 },
  iconButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 42,
    borderRadius: 12,
    paddingHorizontal: 12,
  },
  input: { flex: 1, fontSize: 15 },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 16,
    paddingBottom: 8,
  },
  sectionTitle: { fontSize: 15, fontWeight: '700', marginBottom: 4 },
  sectionTop: { marginTop: 18 },
  clear: { fontSize: 13, fontWeight: '600' },
  recentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 46,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  recentText: { flex: 1, fontSize: 14 },
  hint: { fontSize: 13, paddingVertical: 8 },
  personRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 64,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  personName: { fontSize: 14, fontWeight: '600' },
  personSub: { fontSize: 13, marginTop: 2 },
  newRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
    marginTop: 16,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 10,
  },
  newIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  hitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 60,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
