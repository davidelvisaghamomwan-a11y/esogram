/**
 * Create flow - Gallery picker (/create-flow/gallery?mode=post).
 *
 * A picked photo or video opens the shared editor at once. The editor sits on
 * top of this picker, so Back returns here to choose another item. The camera
 * button opens the capture screen; a capture also opens the editor on top of
 * this picker. No type selector or Ready-to-edit page exists in this flow.
 */
import { useLocalSearchParams, router, type Href } from 'expo-router';
import { Platform } from 'react-native';
import { useMemo } from 'react';
import MediaGalleryPicker from '@/src/components/MediaGalleryPicker';
import { cameraPath, createRouterNavigation, getCreateAudioPreset, parseCreateMode } from '@/src/navigation/createFlow';
import * as ImagePicker from 'expo-image-picker';
import { go } from '@/utils/navigation';
import type { MediaAsset } from '@/src/types/create';

export default function CreateFlowGalleryRoute() {
  const search = useLocalSearchParams<{ mode?: string }>();
  const mode = parseCreateMode(typeof search.mode === 'string' ? search.mode : 'post');
  const navigation = useMemo(() => createRouterNavigation(), []);

  const close = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/home' as Href);
  };

  const openPicked = (assets: MediaAsset[]) => {
    if (assets.length === 0) return;
    const hasPhoto = assets.some((asset) => asset.type === 'photo');
    navigation.push('Editor', {
      assets,
      type: hasPhoto ? 'post' : 'reel',
      direct: true,
      storyMode: mode === 'story',
      audio: getCreateAudioPreset() ?? undefined,
    });
  };

  const pickOnWeb = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images', 'videos'],
        allowsMultipleSelection: true,
        selectionLimit: 10,
        quality: 1,
      });
      if (result.canceled || !result.assets?.length) return;
      openPicked(result.assets.map((asset, index) => ({
        id: `gallery-${Date.now()}-${index}`,
        uri: asset.uri,
        type: asset.type === 'video' ? 'video' : 'photo',
        width: asset.width || 1080,
        height: asset.height || 1920,
        // Expo derives web picker duration from HTMLVideoElement.duration (seconds).
        duration: asset.type === 'video' && Number.isFinite(asset.duration) ? Number(asset.duration) : 0,
        filename: asset.fileName ?? undefined,
        creationTime: Date.now(),
      })));
    } catch {
      // The picker stays open when the browser file chooser cannot start.
    }
  };

  if (Platform.OS === 'web') {
    return (
      <MediaGalleryPicker
        allowMultiple
        storyMode={mode === 'story'}
        maxSelect={10}
        onClose={close}
        onPick={openPicked}
        onChooseFiles={() => void pickOnWeb()}
      />
    );
  }

  return (
    <MediaGalleryPicker
      allowMultiple
      storyMode={mode === 'story'}
      maxSelect={10}
      onClose={close}
      onPick={openPicked}
      onOpenDrafts={() => go('/create/drafts')}
      onCamera={() => router.push(cameraPath(mode) as Href)}
    />
  );
}
