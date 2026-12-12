import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { inferMimeType, type PickedMedia } from '@/lib/uploads';
import type { CreateMedia } from '@/store/createStore';

/** Export the editor's center crop and rotation before compression/upload. */
export async function preparePostMedia(asset: CreateMedia): Promise<PickedMedia> {
  const original: PickedMedia = {
    uri: asset.uri,
    kind: asset.type,
    fileName: asset.fileName ?? (asset.type === 'video' ? 'post.mp4' : 'post.jpg'),
    mimeType: inferMimeType(asset.type, asset.fileName ?? '', asset.mimeType),
    width: asset.width,
    height: asset.height,
    fileSize: asset.fileSize ?? null,
    durationMs: asset.duration === undefined ? null : Math.round(asset.duration * 1000),
  };
  if (asset.type === 'video' || (!asset.rotation && !asset.cropRatio)) return original;

  const actions = asset.rotation ? [{ rotate: asset.rotation }] : [];
  let image = await manipulateAsync(asset.uri, actions, { format: SaveFormat.JPEG, compress: 0.94 });
  if (asset.cropRatio) {
    const width = Math.max(1, Math.min(image.width, Math.round(image.height * asset.cropRatio)));
    const height = Math.max(1, Math.min(image.height, Math.round(image.width / asset.cropRatio)));
    if (width !== image.width || height !== image.height) {
      image = await manipulateAsync(image.uri, [{
        crop: {
          originX: Math.floor((image.width - width) / 2),
          originY: Math.floor((image.height - height) / 2),
          width,
          height,
        },
      }], { format: SaveFormat.JPEG, compress: 0.92 });
    }
  }
  return { ...original, ...image, mimeType: 'image/jpeg', fileName: 'post.jpg', fileSize: null };
}
