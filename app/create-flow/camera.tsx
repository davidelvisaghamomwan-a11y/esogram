/** Create flow - Camera route (/create-flow/camera?mode=post). Capture opens the editor directly. */
import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { createRouterNavigation, parseCreateMode } from '@/src/navigation/createFlow';
import type { RootStackScreenProps } from '@/src/navigation/types';
import CameraScreen from '@/src/screens/CameraScreen';

export default function CreateFlowCameraRoute() {
  const search = useLocalSearchParams<{ mode?: string }>();
  const mode = parseCreateMode(typeof search.mode === 'string' ? search.mode : 'reel');
  const navigation = useMemo(() => createRouterNavigation<'Camera'>(), []);
  const route = useMemo(
    () =>
      ({ key: 'create-flow-camera', name: 'Camera', params: { mode } }) as unknown as RootStackScreenProps<'Camera'>['route'],
    [mode]
  );
  return <CameraScreen navigation={navigation} route={route} />;
}
