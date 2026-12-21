import { router, Stack } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/lib/theme';
import { DEFAULT_ADJUSTMENTS, DEFAULT_SETTINGS, useCreateStore } from '@/store/createStore';
import { resumeSharedEditorDraft } from '@/src/navigation/createFlow';
import { legacyReelHandoff } from '@/src/navigation/legacyReelHandoff';
import { DEFAULT_REEL_ADVANCED, peekReelDraft } from '@/src/navigation/reelDraft';
import type { SharedEditorDraft } from '@/src/screens/TikTokStyleEditor/editorDraft';

function leave() {
  if (router.canGoBack()) router.back();
  else router.replace('/create/reel/picker');
}

function openSharedEditor(draft: SharedEditorDraft) {
  if (!resumeSharedEditorDraft(draft, { replace: true })) leave();
}

/** Compatibility entry point for the Reel picker and old editor links. */
export default function LegacyReelEditRoute() {
  const theme = useTheme();
  const handled = useRef(false);
  const [pending, setPending] = useState<SharedEditorDraft | null>(null);
  useEffect(() => {
    if (handled.current) return;
    handled.current = true;
    const legacy = peekReelDraft();
    const create = useCreateStore.getState();
    const draft = legacyReelHandoff(legacy, create);
    if (!draft) {
      router.replace('/create/reel/picker');
      return;
    }
    const advanced = Object.keys(DEFAULT_REEL_ADVANCED).some((key) => {
      const setting = key as keyof typeof DEFAULT_REEL_ADVANCED;
      return legacy.advanced[setting] !== DEFAULT_REEL_ADVANCED[setting];
    });
    // The shared editor does not represent every legacy sticker payload or text effect.
    // Let the owner decide before converting an in-progress project.
    const settingsChanged = Object.keys(DEFAULT_SETTINGS).some((key) => {
      const setting = key as keyof typeof DEFAULT_SETTINGS;
      return create.settings[setting] !== DEFAULT_SETTINGS[setting];
    });
    const adjustmentsChanged = Object.keys(DEFAULT_ADJUSTMENTS).some((key) => {
      const setting = key as keyof typeof DEFAULT_ADJUSTMENTS;
      return create.adjustments[setting] !== DEFAULT_ADJUSTMENTS[setting];
    });
    const unsupportedEdits = legacy.stickers.length > 0 || legacy.texts.some((item) => item.style === 'shadow') ||
      create.tags.length > 0 || Boolean(create.location) || settingsChanged || adjustmentsChanged ||
      create.filter !== 'Original' || Object.keys(create.mediaEdits).length > 0 ||
      Object.values(create.shareTo).some(Boolean);
    if (advanced || unsupportedEdits) setPending(draft);
    else openSharedEditor(draft);
  }, []);
  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <Stack.Screen options={{ headerShown: false }} />
      {pending ? <>
        <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>Review your Reel settings</Text>
        <Text style={{ color: theme.textMuted }}>
          Your clips will open in the shared editor. Some previous stickers, text effects, tags, location, adjustments, sharing or advanced settings may not carry over.
        </Text>
        <Pressable accessibilityRole="button" style={styles.button} onPress={leave}>
          <Text style={{ color: theme.text }}>Go back</Text>
        </Pressable>
        <Pressable accessibilityRole="button" style={styles.button} onPress={() => openSharedEditor(pending)}>
          <Text style={{ color: theme.accent }}>Continue to editor</Text>
        </Pressable>
      </> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: 'center', padding: 24, gap: 8 },
  title: { fontSize: 20, fontWeight: '700' },
  button: { minHeight: 48, justifyContent: 'center' },
});
