/**
 * Avatar creator.
 *
 * Route: /settings/avatar/create
 * Deep links: instaclone://settings/avatar/create, https://instaclone.app/settings/avatar/create
 *
 * Pick a skin tone, hair, outfit and mood. The preview is an emoji build, the
 * same figure the Avatars tab sends, so the picker and this screen agree.
 * Saved to AsyncStorage; the picker reads the saved poses.
 */
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { Notice, useNotice } from '@/components/profile/ui';
import { goBack } from '@/utils/navigation';

const KEY = 'instaclone.avatar.v1';
const SKINS = ['🏻', '🏼', '🏽', '🏾', '🏿'];
const HAIR = [
  { id: 'short', label: 'Short', glyph: '💇' },
  { id: 'curly', label: 'Curly', glyph: '🦱' },
  { id: 'long', label: 'Long', glyph: '👩' },
  { id: 'bun', label: 'Bun', glyph: '🍡' },
];
const OUTFITS = [
  { id: 'tee', label: 'T-shirt', glyph: '👕' },
  { id: 'hoodie', label: 'Hoodie', glyph: '🧥' },
  { id: 'dress', label: 'Dress', glyph: '👗' },
  { id: 'jacket', label: 'Jacket', glyph: '🥼' },
];
const MOODS = [
  { id: 'smile', label: 'Smile', glyph: '🙂' },
  { id: 'laugh', label: 'Laugh', glyph: '😄' },
  { id: 'cool', label: 'Cool', glyph: '😎' },
  { id: 'love', label: 'Love', glyph: '🥰' },
];

export default function AvatarCreateRoute() {
  const theme = useTheme();
  const { safeBottom } = useLayout();
  const { notice, show } = useNotice();
  const [skin, setSkin] = useState('🏽');
  const [hair, setHair] = useState('short');
  const [outfit, setOutfit] = useState('tee');
  const [mood, setMood] = useState('smile');

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        if (!raw) return;
        const saved = JSON.parse(raw) as { skin?: string; hair?: string; outfit?: string; mood?: string };
        if (saved.skin) setSkin(saved.skin);
        if (saved.hair) setHair(saved.hair);
        if (saved.outfit) setOutfit(saved.outfit);
        if (saved.mood) setMood(saved.mood);
      })
      .catch(() => {});
  }, []);

  const save = async () => {
    await AsyncStorage.setItem(KEY, JSON.stringify({ skin, hair, outfit, mood })).catch(() => {});
    show('Avatar saved');
    goBack('/settings/messages');
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable onPress={() => goBack('/settings/messages')} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Create your avatar</Text>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: safeBottom + 30 }}>
        <View style={[styles.preview, { backgroundColor: theme.surface }]}>
          <Text style={{ fontSize: 96 }}>{MOODS.find((item) => item.id === mood)?.glyph ?? '🙂'}</Text>
          <Text style={[styles.previewCaption, { color: theme.textMuted }]}>
            {HAIR.find((item) => item.id === hair)?.label} · {OUTFITS.find((item) => item.id === outfit)?.label} ·{' '}
            {MOODS.find((item) => item.id === mood)?.label}
          </Text>
        </View>

        <Section title="Skin tone">
          <View style={styles.row}>
            {SKINS.map((tone) => (
              <Pressable
                key={tone}
                onPress={() => setSkin(tone)}
                style={[styles.tone, { borderColor: skin === tone ? theme.accent : theme.border }]}
                accessibilityRole="button"
                accessibilityLabel={`Skin tone ${tone}`}>
                <Text style={{ fontSize: 20 }}>{tone}</Text>
              </Pressable>
            ))}
          </View>
        </Section>

        <Section title="Hair">
          <View style={styles.row}>
            {HAIR.map((item) => (
              <Pressable
                key={item.id}
                onPress={() => setHair(item.id)}
                style={[styles.chip, { borderColor: hair === item.id ? theme.accent : theme.border }]}
                accessibilityRole="button">
                <Text style={{ fontSize: 18 }}>{item.glyph}</Text>
                <Text style={[styles.chipText, { color: theme.text }]}>{item.label}</Text>
              </Pressable>
            ))}
          </View>
        </Section>

        <Section title="Outfit">
          <View style={styles.row}>
            {OUTFITS.map((item) => (
              <Pressable
                key={item.id}
                onPress={() => setOutfit(item.id)}
                style={[styles.chip, { borderColor: outfit === item.id ? theme.accent : theme.border }]}
                accessibilityRole="button">
                <Text style={{ fontSize: 18 }}>{item.glyph}</Text>
                <Text style={[styles.chipText, { color: theme.text }]}>{item.label}</Text>
              </Pressable>
            ))}
          </View>
        </Section>

        <Section title="Mood">
          <View style={styles.row}>
            {MOODS.map((item) => (
              <Pressable
                key={item.id}
                onPress={() => setMood(item.id)}
                style={[styles.chip, { borderColor: mood === item.id ? theme.accent : theme.border }]}
                accessibilityRole="button">
                <Text style={{ fontSize: 18 }}>{item.glyph}</Text>
                <Text style={[styles.chipText, { color: theme.text }]}>{item.label}</Text>
              </Pressable>
            ))}
          </View>
        </Section>

        <Pressable
          onPress={() => void save()}
          style={[styles.save, { backgroundColor: theme.accent }]}
          accessibilityRole="button"
          accessibilityLabel="Save avatar">
          <Text style={{ color: theme.onAccent, fontWeight: '700' }}>Save avatar</Text>
        </Pressable>
      </ScrollView>

      <Notice message={notice} />
    </SafeAreaView>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const theme = useTheme();
  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: theme.textMuted }]}>{title}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 16, fontWeight: '700' },
  preview: { margin: 16, borderRadius: 18, alignItems: 'center', paddingVertical: 24, gap: 8 },
  previewCaption: { fontSize: 12 },
  section: { paddingHorizontal: 16, paddingTop: 12, gap: 8 },
  sectionTitle: { fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.4 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tone: { width: 48, height: 48, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  chip: { minWidth: 76, height: 48, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center', gap: 2, paddingHorizontal: 10 },
  chipText: { fontSize: 11, fontWeight: '600' },
  save: { margin: 16, height: 48, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
});
