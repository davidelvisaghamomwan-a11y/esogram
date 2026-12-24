import { auth } from '@/lib/firebase';
import { readEditorCheckpoint } from '@/src/screens/TikTokStyleEditor/editorDraft';
/** Create flow - Editor route (/create-flow/editor). Uses the TikTok-style editor. */
import { router, Stack, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import {
  clearEditorHandoff,
  peekEditorHandoff,
  handoffFromSharedDraft,
  type EditorHandoff,
} from '@/src/navigation/createFlow';
import TikTokStyleEditor from '@/src/screens/TikTokStyleEditor/TikTokStyleEditor';
import { useEditorStore } from '@/src/store/editorStore';
import type { MediaAsset } from '@/src/types/create';

const EMPTY_HANDOFF: EditorHandoff = {};
const EDITOR_TEST_VIDEO_ID = 'esogram-editor-test-for-bigger-blazes';
const EDITOR_TEST_VIDEO_URI = 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4';

function hydrateStore(handoff: EditorHandoff): void {
  const picked = handoff.assets ?? [];
  if (!picked.length) return;
  // Videos (a reel) or one photo (a photo post) both start the timeline.
  const type = handoff.type === 'post' || picked.some((asset) => asset.type === 'photo') ? 'post' : 'reel';
  useEditorStore.getState().initEditor(picked, type, { speed: handoff.speed ?? 1 });
}

export default function CreateFlowEditorRoute() {
  const params = useLocalSearchParams<{ testVideo?: string }>();
  const requestSampleVideo = __DEV__ && params.testVideo === '1';
  const testModeRef = useRef(false);

  // Fill the store from the handoff during the first render, so the editor
  // never draws with an empty clip list before its mount effect runs.
  const handoffRef = useRef<EditorHandoff | null>(null);
  const backHandler = useRef<(() => void) | null>(null);
  if (handoffRef.current === null) {
    const pending = peekEditorHandoff();
    const handoff: EditorHandoff = requestSampleVideo && !(pending.assets?.length)
      ? {
          assets: [{
            id: EDITOR_TEST_VIDEO_ID,
            uri: EDITOR_TEST_VIDEO_URI,
            type: 'video',
            width: 1280,
            height: 720,
            duration: 15,
            filename: 'ForBiggerBlazes.mp4',
          }],
          type: 'reel',
          speed: 1,
        }
      : pending;
    testModeRef.current = Boolean(handoff.assets?.some((asset) => asset.id === EDITOR_TEST_VIDEO_ID));
    handoffRef.current = handoff;
    hydrateStore(handoff);
  }
  const initial = handoffRef.current ?? EMPTY_HANDOFF;
  const [handoff, setHandoff] = useState<EditorHandoff>(initial);
  const hasMedia = (handoff.assets ?? []).length > 0;

  // Recover an interrupted editing session for this account. Explicitly saved
  // projects still open from Drafts and a new handoff always wins.
  useEffect(() => {
    if (hasMedia) return;
    let pending = true;
    const fallback = () => {
      if (!pending) return;
      pending = false;
      router.replace('/home' as Href);
    };
    const deadline = setTimeout(fallback, 1500);
    void (async () => {
      await auth?.authStateReady();
      const uid = auth?.currentUser?.uid;
      const draft = uid ? await readEditorCheckpoint(uid) : null;
      if (!pending || auth?.currentUser?.uid !== uid) return;
      if (!draft) { fallback(); return; }
      const restored = handoffFromSharedDraft(draft);
      hydrateStore(restored);
      setHandoff(restored);
    })().catch(fallback);
    return () => { pending = false; clearTimeout(deadline); };
  }, [hasMedia]);

  // Cleared when the editor closes.
  useEffect(() => () => clearEditorHandoff(), []);

  const assets = useMemo<MediaAsset[]>(() => handoff.assets ?? [], [handoff]);
  const speed = handoff.speed ?? 1;

  // Back returns to the gallery picker so another photo or video can be picked.
  const close = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/create-flow/gallery?mode=post' as Href);
  };

  if (!hasMedia) return null;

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
            testMode={testModeRef.current}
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
