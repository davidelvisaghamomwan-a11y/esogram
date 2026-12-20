import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { searchAll } from '@/lib/api';
import { searchLocations } from '@/lib/locationApi';
import { STORY } from '@/lib/storyTheme';

type TagResult = { id: string; name: string };

export function StoryTagPicker({ type, onClose, onPick }: {
  type: 'mention' | 'location' | null;
  onClose: () => void;
  onPick: (result: TagResult) => void;
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<TagResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { setQuery(''); setResults([]); setError(''); }, [type]);
  useEffect(() => {
    let active = true;
    const value = query.trim().replace(/^@/, '');
    if (!type || !value) { setResults([]); setLoading(false); return () => { active = false; }; }
    setLoading(true);
    setError('');
    const timer = setTimeout(async () => {
      try {
        if (type === 'mention') {
          const result = await searchAll(value);
          if (active) setResults(result.users.map((user) => ({ id: user.username, name: user.username })));
        } else {
          const result = await searchLocations(value);
          if (!result.ok) throw new Error(result.message);
          if (active) setResults(result.data.map((place) => ({ id: place.id, name: place.name })));
        }
      } catch { if (active) { setResults([]); setError('Search is unavailable. Try again.'); } }
      finally { if (active) setLoading(false); }
    }, 300);
    return () => { active = false; clearTimeout(timer); };
  }, [query, type]);

  return (
    <Modal visible={Boolean(type)} animationType="slide" onRequestClose={onClose}>
      <View style={styles.screen}>
        <View style={styles.header}>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close tag search" style={styles.close}><Text style={styles.text}>Cancel</Text></Pressable>
          <Text style={styles.title}>{type === 'mention' ? 'Mention' : 'Location'}</Text><View style={styles.close} />
        </View>
        <TextInput value={query} onChangeText={setQuery} autoFocus autoCapitalize="none" autoCorrect={false}
          accessibilityLabel={type === 'mention' ? 'Search accounts' : 'Search locations'}
          placeholder={type === 'mention' ? 'Search accounts' : 'Search locations'} placeholderTextColor={STORY.muted} style={styles.input} />
        {loading ? <ActivityIndicator color={STORY.text} /> : null}
        {error ? <Text style={styles.message}>{error}</Text> : !loading && query.trim() && !results.length ? <Text style={styles.message}>No results found.</Text> : null}
        <ScrollView keyboardShouldPersistTaps="always">
          {results.map((result) => <Pressable key={result.id} onPress={() => onPick(result)} accessibilityRole="button"
            accessibilityLabel={`${type === 'mention' ? 'Mention' : 'Choose location'} ${result.name}`} style={styles.result}>
            <Text style={styles.text}>{type === 'mention' ? `@${result.name}` : result.name}</Text>
          </Pressable>)}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: STORY.background, paddingTop: 40 },
  header: { flexDirection: 'row', alignItems: 'center' },
  close: { minWidth: 72, minHeight: 48, justifyContent: 'center', paddingHorizontal: 12 },
  title: { flex: 1, color: STORY.text, textAlign: 'center', fontSize: 17, fontWeight: '700' },
  input: { minHeight: 48, margin: 12, paddingHorizontal: 12, color: STORY.text, backgroundColor: STORY.input, borderRadius: 10 },
  result: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 16 },
  text: { color: STORY.text, fontSize: 15 },
  message: { color: STORY.muted, padding: 16 },
});
