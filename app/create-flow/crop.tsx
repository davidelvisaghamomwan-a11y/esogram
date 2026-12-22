/**
 * Crop step of the Post flow — /create-flow/crop?uri=…&createdAt=…
 *
 * Receives ONLY the selected photo { uri, createdAt } from the picker.
 * Back returns to the gallery picker; Next opens Filters / Edit.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import PostCrop, { type CropPhoto } from '@/src/screens/PostCrop';
import { hydratePostDraft, peekPostDraft } from '@/src/navigation/PostFlow';
import { track } from '@/lib/diagnostics';
import { getResumeSection, hydrateResumeState } from '@/lib/resumeState';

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

  const [fallbackPhoto, setFallbackPhoto] = useState<CropPhoto | null>(null);

  // Process death can remove the in-memory handoff and query params. Reload
  // only the small photo URI/crop JSON; the image file itself loads lazily.
  useEffect(() => {
    let alive = true;
    void hydrateResumeState()
      .then(() => {
        if (!alive) return;
        const savedDraft = getResumeSection('postDraft') as { selectedPhoto?: CropPhoto } | undefined;
        const savedCrop = getResumeSection('crop');
        const savedPhoto = savedDraft?.selectedPhoto;
        if (savedPhoto && typeof savedPhoto.uri === 'string' && !/^data:/i.test(savedPhoto.uri)) {
          setFallbackPhoto({ uri: savedPhoto.uri, createdAt: Number(savedPhoto.createdAt) || 0 });
        } else if (savedCrop && typeof savedCrop.uri === 'string' && !/^data:/i.test(savedCrop.uri)) {
          setFallbackPhoto({ uri: savedCrop.uri, createdAt: 0 });
        }
        return hydratePostDraft();
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [uri]);

  const draftPhoto = peekPostDraft().selectedPhoto;
  const photo = draftPhoto?.uri === uri
    ? draftPhoto
    : uri
      ? { uri, createdAt }
      : draftPhoto ?? fallbackPhoto;
  return <PostCrop selectedPhoto={photo} onBack={onBack} />;
}
