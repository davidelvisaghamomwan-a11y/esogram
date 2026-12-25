import { DraftList } from '../create/drafts';
import { auth } from '@/lib/firebase';
import { readEditorCheckpoint, releaseDraftMedia } from '@/src/screens/TikTokStyleEditor/editorDraft';
/** Create flow - Editor route (/create-flow/editor). Uses the TikTok-style editor. */
import { router, Stack, type Href } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import {
  clearEditorHandoff,
  peekEditorHandoff,
  handoffFromSharedDraft,
  type EditorHandoff,
} from '@/src/navigation/createFlow';
import TikTokStyleEditor from '@/src/screens/TikTokStyleEditor/TikTokStyleEditor';
import { requestHomePostFocus } from '@/lib/postFocus';
import { useEditorStore } from '@/src/store/editorStore';
import type { MediaAsset } from '@/src/types/create';

const EMPTY_HANDOFF: EditorHandoff = {};

function hydrateStore(handoff: EditorHandoff): void {
  const picked = handoff.assets ?? [];
  if (!picked.length) return;
  // Videos (a reel) or one photo (a photo post) both start the timeline.
  const type = handoff.type === 'post' || picked.some((asset) => asset.type === 'photo') ? 'post' : 'reel';
  useEditorStore.getState().initEditor(picked, type, { speed: handoff.speed ?? 1 });
}

export default function CreateFlowEditorRoute() {
  // Fill the store from the handoff during the first render, so the editor
  // never draws with an empty clip list before its mount effect runs.
  const handoffRef = useRef<EditorHandoff | null>(null);
  const backHandler = useRef<(() => void) | null>(null);
  if (handoffRef.current === null) {
    const handoff = peekEditorHandoff();
    handoffRef.current = handoff;
    hydrateStore(handoff);
  }
  const initial = handoffRef.current ?? EMPTY_HANDOFF;
  const [handoff, setHandoff] = useState<EditorHandoff>(initial);
  const [draftsOpen, setDraftsOpen] = useState(false);
  const [generation, setGeneration] = useState(0);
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

  useEffect(() => () => releaseDraftMedia(handoff.draft), [handoff.draft]);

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
            key={generation}
            openDrafts={() => setDraftsOpen(true)}
            assets={assets}
            draft={handoff.draft}
            initialSpeed={speed}
            storyMode={handoff.storyMode === true}
            postMode={handoff.type === 'post' && handoff.storyMode !== true}
            initialAudience={handoff.audience === 'CLOSE_FRIENDS' ? 'CLOSE_FRIENDS' : 'EVERYONE'}
            initialAudio={handoff.audio ?? null}
            onClose={close}
            backHandler={backHandler}
            onPosted={(postId) => {
              requestHomePostFocus(postId);
              router.replace('/home' as Href);
            }}
          />
          {draftsOpen && <Modal visible animationType="slide" onRequestClose={() => setDraftsOpen(false)}>
            <DraftList embedded close={() => setDraftsOpen(false)} resume={draft => {
              const next = handoffFromSharedDraft(draft);
              setDraftsOpen(false);
              setHandoff(next);
              setGeneration(value => value + 1);
            }} />
          </Modal>}
        </GestureHandlerRootView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
