import { Alert, Pressable, Text } from 'react-native';
import { manageGalleryAccess } from '../lib/galleryLibrary';

export function LimitedGalleryAccess({ onChange, color }: { onChange: () => void; color: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Manage photo and video access"
      style={{ paddingHorizontal: 16, paddingVertical: 10 }}
      onPress={() => {
        void manageGalleryAccess().then(onChange).catch(() => {
          Alert.alert('Could not manage media access', 'Open Settings to select more photos and videos.');
        });
      }}>
      <Text style={{ color }}>Only selected photos and videos are shown. Select more</Text>
    </Pressable>
  );
}
