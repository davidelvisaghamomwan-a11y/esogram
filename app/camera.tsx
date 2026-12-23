/** Camera — /camera. Opens the same camera screen with optional effectId. */
import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { createRouterNavigation, parseCreateMode } from '@/src/navigation/createFlow';
import type { RootStackScreenProps } from '@/src/navigation/types';
import CameraScreen from '@/src/screens/CameraScreen';

export default function CameraRoute() {
  const search = useLocalSearchParams<{ mode?: string; effectId?: string }>();
  const mode = parseCreateMode(typeof search.mode === 'string' ? search.mode : 'reel');
  const effectId = typeof search.effectId === 'string' && search.effectId.trim() ? search.effectId : undefined;
  const navigation = useMemo(() => createRouterNavigation<'Camera'>(), []);
  const route = useMemo(
    () =>
      ({ key: 'camera', name: 'Camera', params: { mode, ...(effectId ? { effectId } : {}) } }) as unknown as RootStackScreenProps<'Camera'>['route'],
    [mode, effectId],
  );
  return <CameraScreen navigation={navigation} route={route} />;
}
