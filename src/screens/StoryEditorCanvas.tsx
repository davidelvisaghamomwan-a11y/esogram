/**
 * Story editor canvas. Uses the same TikTok-style editor as the plus button,
 * with story-only Your Story and Close Friends buttons.
 */
import { useLocalSearchParams, router } from 'expo-router';
import { useMemo, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import TikTokStyleEditor from '@/src/screens/TikTokStyleEditor/TikTokStyleEditor';
import { useEditorStore } from '@/src/store/editorStore';
import type { MediaAsset } from '@/src/types/create';
import type { PostAudience } from '@/lib/api';
import { colors, radius } from '@/src/theme';

function param(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? '' : value ?? '';
}

/** Same uri gives the same id on every render, even when mediaId is absent. */
function stableMediaId(uri: string): string {
  let hash = 2166136261;
  for (let index = 0; index < uri.length; index += 1) {
    hash ^= uri.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `story-${(hash >>> 0).toString(36)}`;
}

export default function StoryEditorCanvas() {
  const params = useLocalSearchParams();
  const uri = param(params.uri);
  const kind = param(params.kind) === 'video' ? 'video' : 'photo';
  const durationMs = Number(param(params.duration)) || (kind === 'video' ? 15000 : 0);
  const mediaId = param(params.mediaId) || stableMediaId(uri);
  const audience: PostAudience = param(params.audience) === 'close_friends' ? 'CLOSE_FRIENDS' : 'EVERYONE';

  const assets = useMemo<MediaAsset[]>(
    () =>
      uri
        ? [
            {
              id: mediaId,
              uri,
              type: kind,
              width: 1080,
              height: 1920,
              duration: kind === 'video' ? Math.max(1, durationMs / 1000) : 0,
              creationTime: Date.now(),
            },
          ]
        : [],
    [durationMs, kind, mediaId, uri]
  );

  const initialized = useRef(false);
  if (!initialized.current && assets.length) {
    initialized.current = true;
    useEditorStore.getState().initEditor(assets, assets[0].type === 'photo' ? 'post' : 'reel', { speed: 1 });
  }

  const close = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/home' as never);
  };

  if (!assets.length) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyText}>Choose a photo or video for your story.</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={close} style={styles.backButton}>
          <Text style={styles.backLabel}>Back</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <TikTokStyleEditor
      key={`${uri}-${kind}`}
      assets={assets}
      storyMode
      initialAudience={audience}
      onClose={close}
      onPosted={() => router.replace('/home' as never)}
    />
  );
}

const styles = StyleSheet.create({
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, backgroundColor: colors.background, padding: 24 },
  emptyText: { color: colors.text, fontSize: 16, textAlign: 'center' },
  backButton: { minHeight: 48, paddingHorizontal: 24, borderRadius: radius.pill, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  backLabel: { color: colors.text, fontSize: 15, fontWeight: '600' },
});
