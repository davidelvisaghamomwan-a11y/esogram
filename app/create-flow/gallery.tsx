/** November 2026 Create flow - Gallery Picker route (/create-flow/gallery?mode=reel). */
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { createRouterNavigation, parseCreateMode } from '@/src/navigation/createFlow';
import type { RootStackScreenProps } from '@/src/navigation/types';
import GalleryPicker from '@/src/screens/GalleryPicker';
import type { MediaAsset } from '@/src/types/create';

export default function CreateFlowGalleryRoute() {
  const search = useLocalSearchParams<{ mode?: string }>();
  const mode = parseCreateMode(typeof search.mode === 'string' ? search.mode : undefined);
  const navigation = useMemo(() => createRouterNavigation<'GalleryPicker'>(), []);
  const route = useMemo(
    () =>
      ({ key: 'create-flow-gallery', name: 'GalleryPicker', params: { mode } }) as unknown as RootStackScreenProps<'GalleryPicker'>['route'],
    [mode]
  );
  const openStory = (asset: MediaAsset) => {
    router.push({ pathname: '/story/editor', params: { uri: asset.uri, kind: 'photo', duration: '5000' } });
  };
  return <GalleryPicker navigation={navigation} route={route} onOpenStory={openStory} />;
}
