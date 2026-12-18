/** November 2026 Create flow - Camera route (/create-flow/camera?mode=story). */
import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { createRouterNavigation, parseCreateMode } from '@/src/navigation/createFlow';
import type { RootStackScreenProps } from '@/src/navigation/types';
import CameraScreen from '@/src/screens/CameraScreen';

export default function CreateFlowCameraRoute() {
  const search = useLocalSearchParams<{ mode?: string; audioId?: string; audio?: string; audioName?: string; effectId?: string; postId?: string }>();
  const mode = parseCreateMode(typeof search.mode === 'string' ? search.mode : 'reel');
  const navigation = useMemo(() => createRouterNavigation<'Camera'>(), []);
  const route = useMemo(
    () =>
      ({ key: 'create-flow-camera', name: 'Camera', params: { mode, audioId: search.audioId ?? search.audio, audioName: search.audioName, effectId: search.effectId, postId: search.postId } }) as unknown as RootStackScreenProps<'Camera'>['route'],
    [mode, search.audioId, search.audio, search.audioName, search.effectId, search.postId]
  );
  return <CameraScreen navigation={navigation} route={route} />;
}
