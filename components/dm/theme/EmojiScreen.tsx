/**
 * Quick reaction picker — /direct/t/:threadId/emoji and /direct/emoji.
 *
 * Double-tap a bubble in this chat and it sends this emoji. The theme suggests
 * one (💖 for Love, 💙 for Ocean, 🧡 for Sunset), but your pick wins until you
 * change it.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { QUICK_EMOJIS } from '@/data/mockThemes';
import { useChatTheme, useQuickEmoji, useThemeActions } from '@/store/themeStore';
import { Notice, useNotice } from '@/components/profile/ui';
import { goBack } from '@/utils/navigation';

export function EmojiScreen({ threadId }: { threadId: string }) {
  const theme = useTheme();
  const { safeBottom } = useLayout();
  const chatTheme = useChatTheme(threadId);
  const current = useQuickEmoji(threadId);
  const actions = useThemeActions();
  const { notice, show } = useNotice();
  const [custom, setCustom] = useState('');

  const choose = (emoji: string) => {
    actions.setEmoji(threadId, emoji);
    Haptics.selectionAsync().catch(() => {});
    show(`Quick reaction set to ${emoji}`);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable onPress={() => goBack(`/direct/t/${threadId}`)} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Emoji</Text>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: safeBottom + 32 }}>
        <Text style={[styles.heading, { color: theme.text }]}>Choose your quick reaction</Text>
        <Text style={[styles.help, { color: theme.textMuted }]}>
          Double-tap a message to send this emoji. Long-press to choose others.
        </Text>

        <View style={[styles.current, { backgroundColor: theme.surface }]}>
          <Text style={styles.currentEmoji}>{current}</Text>
          <View style={{ flex: 1 }}>
            <Text style={[styles.currentTitle, { color: theme.text }]}>Your quick reaction</Text>
            <Text style={[styles.currentMeta, { color: theme.textMuted }]}>
              {chatTheme.name} suggests {chatTheme.emoji}
            </Text>
          </View>
          <View style={[styles.badge, { backgroundColor: theme.accent }]}>
            <Text style={[styles.badgeText, { color: theme.onAccent }]}>Current</Text>
          </View>
        </View>

        <Text style={[styles.section, { color: theme.textMuted }]}>Emojis</Text>
        <View style={styles.grid}>
          {QUICK_EMOJIS.map((item) => {
            const active = item.emoji === current;
            return (
              <Pressable
                key={item.id}
                onPress={() => choose(item.emoji)}
                style={[
                  styles.cell,
                  {
                    borderColor: active ? theme.accent : theme.border,
                    backgroundColor: active ? theme.surface : theme.background,
                  },
                ]}
                accessibilityRole="button"
                accessibilityLabel={`${item.name} ${item.emoji}`}>
                <Text style={styles.emoji}>{item.emoji}</Text>
                <Text style={[styles.emojiName, { color: theme.textMuted }]} numberOfLines={1}>
                  {item.name}
                </Text>
                {item.theme ? (
                  <Text style={[styles.emojiTag, { color: theme.accent }]} numberOfLines={1}>
                    {item.theme}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>

        <Text style={[styles.section, { color: theme.textMuted }]}>Your own</Text>
        <View style={styles.customRow}>
          <TextInput
            value={custom}
            onChangeText={setCustom}
            placeholder="Type or paste an emoji"
            placeholderTextColor={theme.textMuted}
            maxLength={8}
            style={[styles.input, { backgroundColor: theme.dmInput, color: theme.text }]}
          />
          <Pressable
            onPress={() => {
              if (!custom.trim()) return;
              choose(custom.trim());
              setCustom('');
            }}
            style={[styles.saveButton, { backgroundColor: theme.accent }]}
            accessibilityRole="button">
            <Text style={[styles.saveText, { color: theme.onAccent }]}>Set</Text>
          </Pressable>
        </View>

        <Text style={[styles.footnote, { color: theme.textMuted }]}>
          The emoji is yours only. A theme change resets it to the suggestion of the theme.
        </Text>
      </ScrollView>

      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 16, fontWeight: '700' },
  heading: { fontSize: 18, fontWeight: '700', paddingHorizontal: 16, paddingTop: 16 },
  help: { fontSize: 13, lineHeight: 19, paddingHorizontal: 16, paddingTop: 6 },
  current: { flexDirection: 'row', alignItems: 'center', gap: 12, margin: 16, borderRadius: 14, padding: 14 },
  currentEmoji: { fontSize: 34 },
  currentTitle: { fontSize: 14, fontWeight: '700' },
  currentMeta: { fontSize: 12, marginTop: 2 },
  badge: { borderRadius: 12, paddingHorizontal: 8, paddingVertical: 4 },
  badgeText: { fontSize: 11, fontWeight: '700' },
  section: { fontSize: 12, fontWeight: '600', paddingHorizontal: 16, paddingTop: 8, paddingBottom: 10, textTransform: 'uppercase', letterSpacing: 0.4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingHorizontal: 16 },
  cell: { width: '22%', minWidth: 74, aspectRatio: 1, borderRadius: 14, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', gap: 3, padding: 6 },
  emoji: { fontSize: 26 },
  emojiName: { fontSize: 10, textAlign: 'center' },
  emojiTag: { fontSize: 9, fontWeight: '700', textTransform: 'capitalize' },
  customRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, alignItems: 'center' },
  input: { flex: 1, height: 48, borderRadius: 10, paddingHorizontal: 12, fontSize: 18 },
  saveButton: { height: 48, paddingHorizontal: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  saveText: { fontSize: 14, fontWeight: '700' },
  footnote: { fontSize: 12, lineHeight: 18, padding: 16 },
});
