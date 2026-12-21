/** Create flow - Editor route (/create-flow/editor). Uses the TikTok-style editor. */
import { router, Stack, type Href } from 'expo-router';
import { useEffect, useMemo, useRef } from 'react';
import { Modal, StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { clearEditorHandoff, peekEditorHandoff, type EditorHandoff } from '@/src/navigation/createFlow';
import TikTokStyleEditor from '@/src/screens/TikTokStyleEditor/TikTokStyleEditor';
import { useEditorStore } from '@/src/store/editorStore';
import type { MediaAsset } from '@/src/types/create';

const EMPTY_HANDOFF: EditorHandoff = {};

export default function CreateFlowEditorRoute() {
  // Fill the store from the handoff during the first render, so the editor
  // never draws with an empty clip list before its mount effect runs.
  const handoffRef = useRef<EditorHandoff | null>(null);
  const backHandler = useRef<(() => void) | null>(null);
  if (handoffRef.current === null) {
    const handoff = peekEditorHandoff();
    handoffRef.current = handoff;
    // Videos (a reel) or one photo (a photo post) both start the timeline.
    const picked = handoff.assets ?? [];
    if (picked.length > 0) {
      const type = handoff.type === 'post' || picked.some((asset) => asset.type === 'photo') ? 'post' : 'reel';
      useEditorStore.getState().initEditor(picked, type, { speed: handoff.speed ?? 1 });
    }
  }
  const handoff = handoffRef.current ?? EMPTY_HANDOFF;
  // Cleared when the editor closes.
  useEffect(() => () => clearEditorHandoff(), []);

  const assets = useMemo<MediaAsset[]>(() => handoff.assets ?? [], [handoff]);
  const speed = handoff.speed ?? 1;

  // Back returns to the gallery picker so another photo or video can be picked.
  const close = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/create-flow/gallery?mode=post' as Href);
  };

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      {/* Full screen, in its own window: nothing from the tabs or the Home header can draw over it. */}
      <Modal visible animationType="slide" presentationStyle="fullScreen" statusBarTranslucent
        onRequestClose={() => (backHandler.current ?? close)()}>
        <GestureHandlerRootView style={styles.root}>
          <TikTokStyleEditor
            assets={assets}
            draft={handoff.draft}
            initialSpeed={speed}
            storyMode={handoff.storyMode === true}
            postMode={handoff.type === 'post' && handoff.storyMode !== true}
            initialAudience={handoff.audience === 'CLOSE_FRIENDS' ? 'CLOSE_FRIENDS' : 'EVERYONE'}
            initialAudio={handoff.audio ?? null}
            onClose={close}
            backHandler={backHandler}
            onPosted={() => router.replace('/home' as Href)}
          />
        </GestureHandlerRootView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
