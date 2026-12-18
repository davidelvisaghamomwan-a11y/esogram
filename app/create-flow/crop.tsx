import { useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { createRouterNavigation } from '@/src/navigation/createFlow';
import { peekPostDraft } from '@/src/navigation/PostFlow';

export default function OpenPhotoInStudio() {
  const { uri } = useLocalSearchParams<{ uri?: string }>();
  useEffect(() => {
    const navigation = createRouterNavigation();
    const draft = peekPostDraft();
    const photos = uri && draft.selectedPhoto?.uri !== uri ? [{ uri, width: 0, height: 0 }]
      : draft.selectedPhotos?.length ? draft.selectedPhotos : draft.selectedPhoto ? [draft.selectedPhoto] : [];
    if (!photos.length) return navigation.replace('Camera', { mode: 'post' });
    navigation.replace('Editor', { type: 'post', assets: photos.map((photo, index) => ({
      id: photo.uri + index, uri: photo.uri, type: 'photo', duration: 0,
      width: photo.width ?? 0, height: photo.height ?? 0,
    })) });
  }, [uri]);
  return null;
}
