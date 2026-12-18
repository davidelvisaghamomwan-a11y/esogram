/** November 2026 Create flow - Editor route (/create-flow/editor). */
import { useEffect, useMemo, useRef } from 'react';
import {
  clearEditorHandoff,
  createRouterNavigation,
  peekEditorHandoff,
  type EditorHandoff,
} from '@/src/navigation/createFlow';
import type { RootStackScreenProps } from '@/src/navigation/types';
import CreatorStudio from '@/src/screens/CreatorStudio';
import { useEditorStore } from '@/src/store/editorStore';

const EMPTY_HANDOFF: EditorHandoff = {};

export default function CreateFlowEditorRoute() {
  const navigation = useMemo(() => createRouterNavigation<'Editor'>(), []);
  // Fill the store from the handoff during the first render, so the editor
  // never draws with an empty clip list before its mount effect runs.
  const handoffRef = useRef<EditorHandoff | null>(null);
  if (handoffRef.current === null) {
    const handoff = peekEditorHandoff();
    handoffRef.current = handoff;
    if (handoff.assets && handoff.assets.length > 0) {
      useEditorStore.getState().initEditor(handoff.assets, handoff.type ?? 'reel', {
        speed: handoff.speed ?? 1,
      });
      if (handoff.filter) useEditorStore.getState().setFilter(handoff.filter);
    }
  }
  const handoff = handoffRef.current ?? EMPTY_HANDOFF;
  // Cleared when the editor closes.
  useEffect(() => () => clearEditorHandoff(), []);
  const route = useMemo(
    () =>
      ({
        key: 'create-flow-editor',
        name: 'Editor',
        params: {
          assets: handoff.assets,
          type: handoff.type,
          speed: handoff.speed,
          filter: handoff.filter,
          audioId: handoff.audioId,
          audioName: handoff.audioName,
        },
      }) as unknown as RootStackScreenProps<'Editor'>['route'],
    [handoff]
  );
  return <CreatorStudio navigation={navigation} route={route} />;
}
