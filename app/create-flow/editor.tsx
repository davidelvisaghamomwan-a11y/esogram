/** November 2026 Create flow - Editor route (/create-flow/editor). */
import { useEffect, useMemo } from 'react';
import {
  clearEditorHandoff,
  createRouterNavigation,
  peekEditorHandoff,
} from '@/src/navigation/createFlow';
import type { RootStackScreenProps } from '@/src/navigation/types';
import EditorScreen from '@/src/screens/EditorScreen';

export default function CreateFlowEditorRoute() {
  const navigation = useMemo(() => createRouterNavigation<'Editor'>(), []);
  // The handoff is read once for this mount and cleared when the editor closes.
  useEffect(() => () => clearEditorHandoff(), []);
  const route = useMemo(() => {
    const handoff = peekEditorHandoff();
    return {
      key: 'create-flow-editor',
      name: 'Editor',
      params: {
        assets: handoff.assets,
        type: handoff.type,
        speed: handoff.speed,
      },
    } as unknown as RootStackScreenProps<'Editor'>['route'];
  }, []);
  return <EditorScreen navigation={navigation} route={route} />;
}
