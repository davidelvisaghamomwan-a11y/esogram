import * as MediaLibrary from 'expo-media-library';
import { Linking, Platform } from 'react-native';

export function getGalleryAssets(options: Omit<MediaLibrary.AssetsOptions, 'sortBy'>) {
  // One native query orders photos and videos together before applying the cursor.
  // Older Android builds fall back to modification time until the native upgrade.
  const addedTime = (MediaLibrary.SortBy as typeof MediaLibrary.SortBy & {
    addedTime?: MediaLibrary.SortByKey;
  })?.addedTime;
  return MediaLibrary.getAssetsAsync({
    mediaType: ['photo', 'video'],
    ...options,
    sortBy: Platform.OS === 'android'
      ? [
          ...(addedTime ? [[addedTime, false] as [MediaLibrary.SortByKey, boolean]] : []),
          [MediaLibrary.SortBy.modificationTime, false],
          [MediaLibrary.SortBy.default, false],
        ]
      : [[MediaLibrary.SortBy.creationTime, false]],
  });
}

export async function manageGalleryAccess() {
  try {
    await MediaLibrary.presentPermissionsPickerAsync(['photo', 'video']);
  } catch {
    await Linking.openSettings();
  }
}
