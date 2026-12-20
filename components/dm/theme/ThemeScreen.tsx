/**
 * Chat theme picker — /direct/t/:threadId/theme, and /direct/theme.
 *
 * A theme belongs to the conversation, not to you alone: when you apply one,
 * the other person sees it too, and the chat records "You changed the theme to
 * Love" as a centred system line. That is why applying is one extra tap behind
 * a full-screen preview: you see the whole chat before you change it for both
 * of you.
 */
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { CHAT_THEMES, themeById, type ChatTheme } from '@/data/mockThemes';
import { useDmStore } from '@/store/dmStore';
import { useThemeActions } from '@/store/themeStore';
import { ChatBackground, ThemeCard } from '@/components/dm/theme/ui';
import { Notice, useNotice } from '@/components/profile/ui';
import { goBack } from '@/utils/navigation';

export function ThemeScreen({ threadId }: { threadId: string }) {
  const theme = useTheme();
  const { safeBottom } = useLayout();
  const thread = useDmStore((state) => state.threads.find((item) => item.id === threadId));
  const actions = useThemeActions();
  const { notice, show } = useNotice();
  const current = themeById(thread?.theme);
  const [preview, setPreview] = useState<ChatTheme | null>(null);

  const apply = (next: ChatTheme) => {
    actions.setTheme(threadId, next);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setPreview(null);
    show(`Theme changed to ${next.name}`);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable onPress={() => goBack(`/direct/t/${threadId}`)} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Chat Theme</Text>
        <Pressable
          onPress={() => setPreview(current)}
          style={styles.previewButton}
          accessibilityRole="button"
          accessibilityLabel="Preview current theme">
          <Text style={[styles.previewText, { color: theme.accent }]}>Preview</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: safeBottom + 30 }}>
        {/* Current */}
        <View style={[styles.current, { backgroundColor: theme.surface }]}>
          <ChatBackground theme={current} />
          <View style={styles.currentInner}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.currentName, { color: current.id === 'dark' ? '#FFFFFF' : '#000000' }]}>
                {current.name}
              </Text>
              <Text
                style={[
                  styles.currentDesc,
                  { color: current.id === 'dark' ? 'rgba(255,255,255,0.8)' : 'rgba(0,0,0,0.6)' },
                ]}>
                {current.description} · quick reaction {current.emoji}
              </Text>
            </View>
            <View style={[styles.currentBadge, { backgroundColor: theme.accent }]}>
              <Ionicons name="checkmark" size={13} color={theme.onAccent} />
              <Text style={[styles.currentBadgeText, { color: theme.onAccent }]}>Current</Text>
            </View>
          </View>
        </View>

        <Text style={[styles.hint, { color: theme.textMuted }]}>
          A theme changes the background and both bubble colours for everyone in this chat.
        </Text>

        <View style={styles.grid}>
          {CHAT_THEMES.map((item) => (
            <ThemeCard
              key={item.id}
              theme={item}
              current={item.id === current.id}
              onPress={() => setPreview(item)}
            />
          ))}
        </View>
      </ScrollView>

      {/* Full-screen preview */}
      <Modal
        visible={Boolean(preview)}
        animationType="slide"
        onRequestClose={() => setPreview(null)}
        transparent={false}>
        <SafeAreaView style={styles.previewScreen} edges={['top', 'bottom']}>
          {preview ? (
            <>
              <ChatBackground theme={preview} />
              <View style={[styles.previewHead, { borderBottomColor: 'rgba(0,0,0,0.08)' }]}>
                <Pressable onPress={() => setPreview(null)} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Close preview">
                  <Ionicons name="close" size={26} color={preview.id === 'dark' ? '#FFFFFF' : '#000000'} />
                </Pressable>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.previewName, { color: preview.id === 'dark' ? '#FFFFFF' : '#000000' }]}>
                    {preview.name}
                  </Text>
                  <Text style={[styles.previewDesc, { color: preview.id === 'dark' ? 'rgba(255,255,255,0.8)' : 'rgba(0,0,0,0.6)' }]}>
                    {preview.description}
                  </Text>
                </View>
              </View>

              <View style={styles.sample}>
                <View style={[styles.sampleOther, { backgroundColor: preview.otherBubble }]}>
                  <Text style={{ color: preview.otherText, fontSize: 15 }}>Should we still meet on Friday?</Text>
                </View>
                <View style={[styles.sampleOwn, { backgroundColor: preview.ownBubble }]}>
                  <Text style={{ color: preview.ownText, fontSize: 15 }}>Yes. Same table as last time.</Text>
                </View>
                <View style={[styles.sampleOther, { backgroundColor: preview.otherBubble }]}>
                  <Text style={{ color: preview.otherText, fontSize: 15 }}>Perfect {preview.emoji}</Text>
                </View>
              </View>

              <View style={[styles.previewBar, { backgroundColor: 'rgba(255,255,255,0.92)' }]}>
                <Pressable
                  onPress={() => setPreview(null)}
                  style={[styles.secondaryButton, { backgroundColor: '#EFEFEF' }]}
                  accessibilityRole="button">
                  <Text style={[styles.buttonText, { color: '#000000' }]}>Cancel</Text>
                </Pressable>
                <Pressable
                  onPress={() => apply(preview)}
                  style={[styles.primaryButton, { backgroundColor: '#0095F6' }]}
                  accessibilityRole="button"
                  accessibilityLabel={`Apply ${preview.name} theme`}>
                  <Text style={[styles.buttonText, { color: '#FFFFFF' }]}>
                    {preview.id === current.id ? 'Applied' : 'Apply'}
                  </Text>
                </Pressable>
              </View>
            </>
          ) : null}
        </SafeAreaView>
      </Modal>

      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 16, fontWeight: '700' },
  previewButton: { paddingHorizontal: 14, minHeight: 44, justifyContent: 'center' },
  previewText: { fontSize: 14, fontWeight: '700' },
  current: { height: 92, margin: 16, borderRadius: 16, overflow: 'hidden', justifyContent: 'center' },
  currentInner: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 10 },
  currentName: { fontSize: 18, fontWeight: '700' },
  currentDesc: { fontSize: 12, marginTop: 2 },
  currentBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 6 },
  currentBadgeText: { fontSize: 12, fontWeight: '700' },
  hint: { fontSize: 12, lineHeight: 18, paddingHorizontal: 16, paddingBottom: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingHorizontal: 16 },
  previewScreen: { flex: 1 },
  previewHead: { flexDirection: 'row', alignItems: 'center', minHeight: 56, borderBottomWidth: StyleSheet.hairlineWidth },
  previewName: { fontSize: 16, fontWeight: '700' },
  previewDesc: { fontSize: 12, marginTop: 1 },
  sample: { flex: 1, padding: 16, gap: 10 },
  sampleOther: { alignSelf: 'flex-start', maxWidth: '78%', borderRadius: 18, paddingHorizontal: 12, paddingVertical: 9 },
  sampleOwn: { alignSelf: 'flex-end', maxWidth: '78%', borderRadius: 18, paddingHorizontal: 12, paddingVertical: 9 },
  previewBar: { flexDirection: 'row', gap: 10, padding: 12 },
  secondaryButton: { flex: 1, height: 48, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  primaryButton: { flex: 1, height: 48, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 14, fontWeight: '700' },
});
