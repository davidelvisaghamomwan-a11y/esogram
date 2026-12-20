import { Ionicons } from '@expo/vector-icons';
import { useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';

const EMOJI = [
  ['😀', 'Smile'], ['🔥', 'Fire'], ['❤️', 'Heart'], ['⭐', 'Star'], ['🎉', 'Celebrate'], ['✨', 'Sparkle'],
  ['💯', 'Hundred'], ['🙌', 'Hands'], ['😂', 'Laugh'], ['🌟', 'Glowing star'], ['😍', 'Heart eyes'],
  ['🎄', 'Christmas tree'], ['⛄', 'Snowman'], ['🎅', 'Santa'], ['🔔', 'Bell'], ['💖', 'Sparkling heart'],
] as const;
const TABS = ['Search', 'Favorites', 'Stickers', 'Emoji', 'Seasonal', 'Sparkle'] as const;
type Tab = typeof TABS[number];

export function EditorStickerPicker({ backdrop, favorites, onFavorite, onPick, onClose }: {
  backdrop: ReactNode;
  favorites: readonly string[];
  onFavorite: (item: string) => void;
  onPick: (emoji: string, label: string) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<Tab>('Stickers');
  const [query, setQuery] = useState('');
  const options = EMOJI.filter(([emoji, name], index) =>
    tab === 'Search' ? (name.toLowerCase().includes(query.trim().toLowerCase()) || emoji === query.trim()) :
      tab === 'Favorites' ? favorites.includes(emoji) :
        tab === 'Seasonal' ? index >= 11 && index <= 14 :
          tab === 'Sparkle' ? [3, 5, 9, 15].includes(index) : true);
  return (
    <View style={styles.sheet}>
      {backdrop}
      <View style={styles.header}>
        <Text style={[styles.label, styles.title]}>Stickers</Text>
        <Pressable accessibilityRole="button" onPress={onClose} style={styles.pill}><Text style={styles.label}>Done</Text></Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabs} contentContainerStyle={styles.tabContent}>
        {TABS.map((item) => (
          <Pressable key={item} accessibilityRole="tab" accessibilityState={{ selected: item === tab }} onPress={() => setTab(item)}
            style={[styles.pill, item === tab && styles.active]}>
            <Text style={styles.label}>{item}</Text>
          </Pressable>
        ))}
      </ScrollView>
      {tab === 'Search' ? (
        <TextInput accessibilityLabel="Search stickers" value={query} onChangeText={setQuery} placeholder="Search stickers"
          placeholderTextColor="#E8E8E8" style={[styles.label, styles.search]} />
      ) : null}
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.grid}>
        {tab === 'Stickers' ? (
          <>
            <Pressable style={styles.tile} accessibilityRole="button" accessibilityLabel="Add clock sticker"
              onPress={() => onPick(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), 'Clock')}>
              <Ionicons name="time-outline" size={25} color="#FFFFFF" /><Text style={styles.label}>Clock</Text>
            </Pressable>
            <Pressable style={styles.tile} accessibilityRole="button" accessibilityLabel="Add date sticker"
              onPress={() => onPick(new Date().toLocaleDateString([], { month: 'short', day: 'numeric' }), 'Date')}>
              <Ionicons name="calendar-outline" size={25} color="#FFFFFF" /><Text style={styles.label}>Date</Text>
            </Pressable>
          </>
        ) : null}
        {options.map(([emoji, label]) => (
          <Pressable key={emoji} accessibilityRole="button" accessibilityLabel={`Add ${label} sticker`}
            accessibilityHint="Hold to toggle favorite" accessibilityState={{ selected: favorites.includes(emoji) }}
            onPress={() => onPick(emoji, label)} onLongPress={() => onFavorite(emoji)} style={styles.tile}>
            <Text style={styles.emoji}>{emoji}</Text>
            {favorites.includes(emoji) ? <Ionicons name="star" color="#FCDC58" size={11} style={styles.favorite} /> : null}
          </Pressable>
        ))}
        {options.length === 0 ? <Text style={styles.label}>{tab === 'Favorites' ? 'Hold a sticker to add it here.' : 'No stickers found.'}</Text> : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { padding: 12, gap: 9, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: 420, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { color: '#FFFFFF', fontWeight: '800', textShadowColor: '#000000', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3 },
  title: { fontSize: 18 },
  tabs: { flexGrow: 0 },
  tabContent: { gap: 6 },
  pill: { borderRadius: 22, borderWidth: 1, borderColor: 'transparent', backgroundColor: 'rgba(0,0,0,0.55)', paddingHorizontal: 12, minHeight: 36, justifyContent: 'center' },
  active: { borderColor: '#FFFFFF', backgroundColor: '#333333' },
  search: { paddingHorizontal: 12, minHeight: 40, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.55)' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 8 },
  tile: { width: '25%', height: 60, alignItems: 'center', justifyContent: 'center' },
  emoji: { fontSize: 34 },
  favorite: { position: 'absolute', right: 12, top: 7 },
});
