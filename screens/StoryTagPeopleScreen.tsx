import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Poppins_700Bold } from '@expo-google-fonts/poppins/700Bold';
import { useFonts } from 'expo-font';
import { useEffect, useState } from 'react';
import { FlatList, SafeAreaView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SuggestedPeopleForStory } from '@/components/SuggestedPeopleForStory';
import { fetchSearchSuggestions, searchAll, type SearchUser } from '@/lib/api';
import { useTheme } from '@/lib/theme';
import type { StorySticker } from '@/lib/storyData';
import { checkStoryMentionEligibility } from '@/lib/storyApi';
import { StoryPreviewScreen } from '@/screens/StoryPreviewScreen';
import { useProfileStore } from '@/store/profileStore';
import { useStoryMentionDraft } from '@/store/storyMentionDraft';
import { goBack } from '@/utils/navigation';

type Mention = Extract<StorySticker, { type: 'mention' }>;
const findPeople = async (query: string): Promise<SearchUser[]> => {
  const input = query.trim().replace(/^@/, '');
  return (await (input ? searchAll(input) : fetchSearchSuggestions())).users;
};
export function StoryTagPeopleScreen({ searchPeople = findPeople, checkMention = checkStoryMentionEligibility }: { searchPeople?: (query: string) => Promise<SearchUser[]>; checkMention?: (username: string) => Promise<void> } = {}) {
  const theme = useTheme();
  useFonts({ 'Poppins-Bold': Poppins_700Bold, 'Inter-Regular': Inter_400Regular });
  const draft = useStoryMentionDraft((state) => state.draft);
  const [mentions, setMentions] = useState<Mention[]>(() => draft?.mentions ?? []);
  const [query, setQuery] = useState('');
  const [people, setPeople] = useState<SearchUser[]>([]);
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const me = useProfileStore((state) => state.me);
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      void searchPeople(query).then((results) => {
        if (active) { setPeople(results.filter((item) => item.username !== me)); setError(''); }
      }).catch(() => { if (active) { setPeople([]); setError('Could not load people. Try searching again.'); } });
    }, query ? 300 : 0);
    return () => { active = false; clearTimeout(timer); };
  }, [query, me, searchPeople]);
  const close = () => { useStoryMentionDraft.getState().discard(); goBack('/story/camera'); };
  const done = () => { useStoryMentionDraft.getState().finish(mentions); goBack('/story/camera'); };
  const toggle = async (person: SearchUser) => {
    if (checking) return;
    if (mentions.some((item) => item.username.toLowerCase() === person.username.toLowerCase())) {
      setMentions((items) => items.filter((item) => item.username.toLowerCase() !== person.username.toLowerCase()));
      return;
    }
    if (mentions.length >= 20) { setError('You can mention up to 20 people.'); return; }
    setChecking(true);
    try { await checkMention(person.username); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not check mention settings.'); return; }
    finally { setChecking(false); }
    const avatar = typeof person.avatar === 'string' ? person.avatar : typeof person.avatar === 'object' && person.avatar ? person.avatar.uri : '';
    setMentions((items) => [...items, { id: `mention-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, type: 'mention', username: person.username, userId: person.id, userPhotoUrl: avatar, x: 0.5, y: 0.4 + (items.length % 4) * 0.08, scale: 1, style: 'gradient' }]);
    setError('');
  };
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}>
      <View style={styles.nav}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back" onPress={close} style={styles.navSide}><Text style={[styles.back, { color: theme.text }]}>‹</Text></TouchableOpacity>
        <Text style={[styles.title, { color: theme.text }]}>Tag people</Text>
        <TouchableOpacity accessibilityRole="button" disabled={checking} onPress={done} style={styles.navSide}><Text style={[styles.done, { color: theme.accent }]}>Done</Text></TouchableOpacity>
      </View>
      <FlatList data={people} keyExtractor={(person) => person.id || person.username} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}
        ListHeaderComponent={<View style={styles.header}>
          <Text style={[styles.section, { color: theme.textMuted }]}>STORY PREVIEW</Text>
          {draft ? <StoryPreviewScreen uri={draft.uri} isVideo={draft.isVideo} mentions={mentions} onChange={(id, patch) => setMentions((items) => items.map((item) => item.id === id ? { ...item, ...patch } : item))} /> : null}
          <Text style={[styles.hint, { color: theme.textMuted }]}>Move and resize the tag</Text>
          <View style={[styles.search, { backgroundColor: theme.surface }]}>
            <Text accessibilityElementsHidden importantForAccessibility="no" style={[styles.searchIcon, { color: theme.textMuted }]}>⌕</Text>
            <TextInput value={query} onChangeText={setQuery} autoCapitalize="none" autoCorrect={false} placeholder="Search people" placeholderTextColor={theme.textMuted} accessibilityLabel="Search people" style={[styles.input, { color: theme.text }]} />
          </View>
          <Text style={[styles.section, { color: theme.textMuted }]}>SUGGESTED</Text>
          {error ? <Text accessibilityLiveRegion="polite" style={{ color: theme.danger }}>{error}</Text> : null}
        </View>}
        renderItem={({ item }) => <SuggestedPeopleForStory person={item} disabled={checking} selected={mentions.some((mention) => mention.username.toLowerCase() === item.username.toLowerCase())} onPress={() => void toggle(item)} />}
      />
      <View style={[styles.footer, { backgroundColor: theme.surface }]}><Text style={[styles.footerText, { color: theme.textMuted }]}>Tag up to 20 people in your story · {mentions.length}/20</Text></View>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  screen: { flex: 1 }, nav: { flexDirection: 'row', alignItems: 'center', minHeight: 54 }, navSide: { minWidth: 70, paddingHorizontal: 14, minHeight: 48, justifyContent: 'center' },
  back: { fontSize: 36 }, title: { flex: 1, textAlign: 'center', fontSize: 22, fontFamily: 'Poppins-Bold' }, done: { fontSize: 16, fontFamily: 'Poppins-Bold', textAlign: 'right' },
  content: { paddingHorizontal: 16, paddingBottom: 20 }, header: { gap: 12, paddingTop: 12 }, section: { fontFamily: 'Inter-Regular', fontSize: 14 }, hint: { fontFamily: 'Inter-Regular', fontSize: 15, textAlign: 'center' }, search: { flexDirection: 'row', alignItems: 'center', borderRadius: 10, paddingHorizontal: 12 }, searchIcon: { fontSize: 25 }, input: { flex: 1, paddingHorizontal: 10, minHeight: 48, fontFamily: 'Inter-Regular', fontSize: 15 },
  footer: { margin: 16, borderRadius: 10, padding: 14 }, footerText: { textAlign: 'center', fontFamily: 'Inter-Regular', fontSize: 15 },
});
