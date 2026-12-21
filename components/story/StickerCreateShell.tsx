/**
 * The frame every sticker create screen shares: back arrow, title, blue Done,
 * the 9:16 photo with the sticker drawn on it, then the form card below.
 *
 * The screens only supply the sticker preview and their fields.
 */
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { SmartPressable as TouchableOpacity } from '@/components/SmartPressable';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { BRAND_FONT, useBrandFont } from '@/lib/brandFont';
import { useTheme } from '@/lib/theme';

type Props = {
  title: string;
  uri?: string;
  canSave?: boolean;
  onDone: () => void;
  preview: ReactNode;
  children: ReactNode;
};

export function StickerCreateShell({ title, uri, canSave = true, onDone, preview, children }: Props) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useTheme();
  const brandFontReady = useBrandFont();
  const bold = brandFontReady ? { fontFamily: BRAND_FONT } : null;
  const window = useWindowDimensions();
  const previewHeight = Math.max(220, Math.min(400, window.height * 0.40));
  const previewWidth = previewHeight * (9 / 16);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/create-flow/gallery?mode=story'));

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]} edges={['top', 'left', 'right']}>
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <TouchableOpacity onPress={back} style={styles.headerButton} accessibilityRole="button" accessibilityLabel="Go back">
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.text }, bold]} numberOfLines={1}>
          {title}
        </Text>
        <TouchableOpacity
          onPress={onDone}
          disabled={!canSave}
          style={styles.headerButton}
          accessibilityRole="button"
          accessibilityLabel={`Done, add the ${title.toLowerCase()} to the story`}
        >
          <Text style={[styles.headerDone, { color: canSave ? colors.accent : colors.textMuted }, bold]}>Done</Text>
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={insets.top}
      >
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View
            style={[styles.preview, { width: previewWidth, height: previewHeight, backgroundColor: colors.mediaBackground }]}
          >
            {uri ? (
              <Image source={{ uri }} style={styles.previewImage} resizeMode="cover" accessibilityLabel="Story photo" />
            ) : (
              <View style={styles.previewEmpty}>
                <Ionicons name="image-outline" size={36} color={colors.overlayMuted} />
              </View>
            )}
            <View style={styles.previewSticker} pointerEvents="box-none">
              {preview}
            </View>
          </View>

          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>{children}</View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function useStickerScreenStyles() {
  const colors = useTheme();
  const brandFontReady = useBrandFont();
  const bold = brandFontReady ? { fontFamily: BRAND_FONT } : null;
  return { colors, bold };
}

export const stickerFieldStyles = StyleSheet.create({
  card: { gap: 12 },
  label: { fontSize: 15, fontWeight: '600' },
  input: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    fontSize: 17,
  },
  note: { fontSize: 14 },
});

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  header: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 8,
  },
  headerButton: { minWidth: 56, paddingHorizontal: 8, paddingVertical: 8 },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 24, fontWeight: '700' },
  headerDone: { fontSize: 16, fontWeight: '700', textAlign: 'right' },
  content: { alignItems: 'center', gap: 18, paddingTop: 18, paddingHorizontal: 16 },
  preview: { borderRadius: 16, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  previewImage: { ...StyleSheet.absoluteFillObject, width: undefined, height: undefined },
  previewEmpty: { alignItems: 'center', justifyContent: 'center' },
  previewSticker: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', padding: 10 },
  card: {
    alignSelf: 'stretch',
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    gap: 12,
  },
});
