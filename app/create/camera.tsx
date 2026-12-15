/**
 * Camera — /create/camera (esogram://create/camera).
 *
 * Opens the camera directly, without the gallery. The PickerCamera is the same
 * component the Camera tab uses, so flash, flip, timer, beauty, portrait, dual
 * and tap/hold behave the same in both places.
 *
 * After "Use", the shot is added to the picker selection and the app returns to
 * the picker for the current mode (Story by default), with the preview updated.
 */
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { PickerCamera } from '@/components/media-picker/PickerCamera';
import { PICKER_CONFIG } from '@/lib/mediaPickerData';
import { PICKER_TOKENS } from '@/lib/mediaPickerTheme';
import { useMediaPickerStore } from '@/store/mediaPickerStore';
import { go, goBack } from '@/utils/navigation';
import { pickerPathForKind } from '@/utils/mediaPickerDeepLink';

export default function CreateCameraScreen() {
  const insets = useSafeAreaInsets();
  const kind = useMediaPickerStore((state) => state.kind);
  const addCaptured = useMediaPickerStore((state) => state.addCaptured);
  const selected = useMediaPickerStore((state) => state.selected);
  const albums = useMediaPickerStore((state) => state.albums);
  const tokens = PICKER_TOKENS[kind];
  const config = PICKER_CONFIG[kind];

  // Use the real Recents album cover; if the library is empty, show the gallery icon.
  const galleryUri = albums.find((album) => album.title.toLowerCase() === 'recents')?.cover
    ?? selected[0]?.thumbnail
    ?? selected[0]?.uri
    ?? null;

  return (
    <SafeAreaView style={styles.black} edges={['top']}>
      <View style={[styles.header, { height: 50 }]}>
        <Pressable
          onPress={() => goBack('/home')}
          style={styles.headerSide}
          accessibilityRole="button"
          accessibilityLabel="Close camera">
          <Ionicons name="close" size={24} color="#FFFFFF" />
        </Pressable>
        <Text style={styles.title}>Camera</Text>
        <View style={styles.headerSide} />
      </View>

      <PickerCamera
        tokens={tokens}
        maxSeconds={config.maxSeconds}
        galleryUri={galleryUri}
        onOpenGallery={() => go(pickerPathForKind(kind))}
        onClose={() => goBack('/home')}
        onCaptured={(asset) => {
          addCaptured(asset);
          // Back to the picker with the new shot selected and previewed.
          go(pickerPathForKind(kind));
        }}
      />
      <View style={{ height: insets.bottom }} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  black: { flex: 1, backgroundColor: '#000000' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4 },
  headerSide: { width: 64, height: 50, alignItems: 'flex-start', justifyContent: 'center', paddingHorizontal: 8 },
  title: { flex: 1, color: '#FFFFFF', fontSize: 16, fontWeight: '700', textAlign: 'center' },
});
