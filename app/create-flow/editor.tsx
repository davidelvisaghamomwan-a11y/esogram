/** Create flow - Editor route (/create-flow/editor). Uses the TikTok-style editor. */
import { router, Stack, type Href } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Modal, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { profileStoreReady, useProfileStore } from '@/store/profileStore';
import {
  clearEditorHandoff,
  handoffFromSharedDraft,
  peekEditorHandoff,
  type EditorHandoff,
} from '@/src/navigation/createFlow';
import { loadSharedEditorDraft } from '@/src/screens/TikTokStyleEditor/editorDraft';
import TikTokStyleEditor from '@/src/screens/TikTokStyleEditor/TikTokStyleEditor';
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
  const hydratedRef = useRef(false);
  if (handoffRef.current === null) {
    const handoff = peekEditorHandoff();
    handoffRef.current = handoff;
    hydrateStore(handoff);
    hydratedRef.current = (handoff.assets ?? []).length > 0;
  }
  const initial = handoffRef.current ?? EMPTY_HANDOFF;
  const needsRecovery = !hydratedRef.current;
  const [handoff, setHandoff] = useState<EditorHandoff>(initial);
  const [restoring, setRestoring] = useState(needsRecovery);

  // Android can cold-restore this route after killing the process in the
  // background. The in-memory handoff is gone, so reload the small draft JSON
  // from AsyncStorage, then rebuild the timeline (media files load lazily).
  useEffect(() => {
    if (!restoring) return;
    let alive = true;
    void profileStoreReady
      .then(async () => {
        const owner = useProfileStore.getState().me;
        const draft = await loadSharedEditorDraft(owner);
        if (!alive) return;
        if (!draft) {
          setRestoring(false);
          router.replace('/home' as Href);
          return;
        }
        const restored = handoffFromSharedDraft(draft);
        handoffRef.current = restored;
        hydrateStore(restored);
        hydratedRef.current = true;
        setHandoff(restored);
        setRestoring(false);
      })
      .catch(() => {
        if (!alive) return;
        setRestoring(false);
        router.replace('/home' as Href);
      });
    return () => { alive = false; };
  }, [restoring]);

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
          {restoring ? (
            <View style={styles.loading} accessibilityLabel="Restoring draft">
              <ActivityIndicator color="#FFFFFF" />
            </View>
          ) : (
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
          )}
        </GestureHandlerRootView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#000000' },
});
