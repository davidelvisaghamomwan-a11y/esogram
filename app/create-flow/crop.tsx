/**
 * Crop step of the Post flow — /create-flow/crop?uri=…&createdAt=…
 *
 * Receives ONLY the selected photo { uri, createdAt } from the picker.
 * Back returns to the gallery picker; Next opens Filters / Edit.
 * A cold start never restores this route or an old draft.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import PostCrop from '@/src/screens/PostCrop';
import { peekPostDraft } from '@/src/navigation/PostFlow';
import { track } from '@/lib/diagnostics';

export default function CreateFlowCropRoute() {
  useEffect(() => { track('crop_opened'); }, []);
  const search = useLocalSearchParams<{ uri?: string; createdAt?: string }>();
  const uri = typeof search.uri === 'string' ? search.uri : '';
  const createdRaw = typeof search.createdAt === 'string' ? Number(search.createdAt) : 0;
  const createdAt = Number.isFinite(createdRaw) ? createdRaw : 0;

  const onBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/create/post/picker' as never);
  };

  const draftPhoto = peekPostDraft().selectedPhoto;
  const photo = draftPhoto?.uri === uri
    ? draftPhoto
    : uri
      ? { uri, createdAt }
      : draftPhoto;

  useEffect(() => {
    if (!photo) router.replace('/create/post/picker' as never);
  }, [photo]);

  if (!photo) return null;
  return <PostCrop selectedPhoto={photo} onBack={onBack} />;
}
