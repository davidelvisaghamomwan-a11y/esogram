/**
 * Wallpaper picker — /direct/t/:threadId/wallpaper and /direct/wallpaper.
 *
 * A wallpaper is yours only. It sits over the theme background, keeps the
 * theme's bubble colours, and never shows on the other person's phone.
 *
 * Presets: tap one, tune blur / opacity / brightness, look at it full screen,
 * then Apply. Custom: pick from the library or take a photo, then the same
 * tuning sheet. Remove goes back to the theme background.
 */
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import {
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import {
  DEFAULT_WALLPAPER_TUNING,
  WALLPAPERS,
  wallpaperFrom,
  type Wallpaper,
  type WallpaperConfig,
} from '@/data/mockThemes';
import { useChatTheme, useChatWallpaper, useThemeActions } from '@/store/themeStore';
import { ChatBackground, ValueSlider } from '@/components/dm/theme/ui';
import { Notice, useNotice } from '@/components/profile/ui';
import { goBack } from '@/utils/navigation';

export function WallpaperScreen({ threadId }: { threadId: string }) {
  const theme = useTheme();
  const { safeBottom } = useLayout();
  const chatTheme = useChatTheme(threadId);
  const wallpaper = useChatWallpaper(threadId);
  const actions = useThemeActions();
  const { notice, show } = useNotice();
  const [draft, setDraft] = useState<WallpaperConfig | null>(null);

  const pick = async (from: 'library' | 'camera') => {
    const permission =
      from === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      show(from === 'camera' ? 'Camera permission is needed' : 'Photo permission is needed');
      return;
    }
    const result =
      from === 'camera'
        ? await ImagePicker.launchCameraAsync({ quality: 0.8 })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
    if (result.canceled || !result.assets?.length) return;
    const asset = result.assets[0];
    setDraft({
      id: 'custom',
      imageUrl: asset.uri,
      isCustom: true,
      ...DEFAULT_WALLPAPER_TUNING,
      opacity: 70,
    });
  };

  const apply = () => {
    if (!draft) return;
    actions.setWallpaper(threadId, draft);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setDraft(null);
    show('Wallpaper applied');
  };

  const remove = () => {
    actions.removeWallpaper(threadId);
    show('Wallpaper removed');
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable onPress={() => goBack(`/direct/t/${threadId}`)} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Wallpaper</Text>
        <Pressable
          onPress={remove}
          disabled={!wallpaper}
          style={styles.headerAction}
          accessibilityRole="button"
          accessibilityLabel="Remove wallpaper">
          <Text style={[styles.headerActionText, { color: wallpaper ? '#ED4956' : theme.textMuted }]}>
            Remove
          </Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: safeBottom + 32 }}>
        {/* Preview of the chat as it looks now */}
        <View style={[styles.previewCard, { borderColor: theme.border }]}>
          <ChatBackground theme={chatTheme} wallpaper={wallpaper} />
          <View style={styles.previewBubbles}>
            <View style={[styles.other, { backgroundColor: chatTheme.otherBubble }]}>
              <Text style={{ color: chatTheme.otherText, fontSize: 13 }}>Lake this weekend?</Text>
            </View>
            <View style={[styles.own, { backgroundColor: chatTheme.ownBubble }]}>
              <Text style={{ color: chatTheme.ownText, fontSize: 13 }}>I will bring the camera.</Text>
            </View>
          </View>
          <Text style={[styles.previewNote, { color: chatTheme.id === 'dark' ? '#FFFFFF' : '#000000' }]}>
            {wallpaper ? 'Your wallpaper · only you see it' : 'Theme background · pick a wallpaper'}
          </Text>
        </View>

        <Text style={[styles.section, { color: theme.textMuted }]}>Default wallpapers</Text>
        <View style={styles.grid}>
          {WALLPAPERS.map((item) => (
            <WallpaperTile
              key={item.id}
              item={item}
              active={wallpaper?.id === item.id && !wallpaper?.isCustom}
              onPress={() => setDraft(wallpaperFrom(item, DEFAULT_WALLPAPER_TUNING))}
            />
          ))}
        </View>

        <Text style={[styles.section, { color: theme.textMuted }]}>Your own</Text>
        <View style={styles.customRow}>
          <Pressable
            onPress={() => pick('library')}
            style={[styles.customButton, { borderColor: theme.border }]}
            accessibilityRole="button">
            <Ionicons name="images-outline" size={22} color={theme.text} />
            <Text style={[styles.customText, { color: theme.text }]}>Upload from gallery</Text>
          </Pressable>
          <Pressable
            onPress={() => pick('camera')}
            style={[styles.customButton, { borderColor: theme.border }]}
            accessibilityRole="button">
            <Ionicons name="camera-outline" size={22} color={theme.text} />
            <Text style={[styles.customText, { color: theme.text }]}>Take a photo</Text>
          </Pressable>
        </View>
        {wallpaper?.isCustom ? (
          <Pressable
            onPress={() =>
              setDraft({
                ...wallpaper,
                blur: wallpaper.blur,
                opacity: wallpaper.opacity,
                brightness: wallpaper.brightness,
              })
            }
            style={[styles.editRow, { borderColor: theme.border }]}
            accessibilityRole="button">
            <Image source={{ uri: wallpaper.imageUrl }} style={styles.editThumb} blurRadius={2} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.customText, { color: theme.text }]}>Your photo</Text>
              <Text style={[styles.editMeta, { color: theme.textMuted }]}>
                Blur {wallpaper.blur} · Opacity {wallpaper.opacity} · Brightness {wallpaper.brightness}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
          </Pressable>
        ) : null}

        <Text style={[styles.footnote, { color: theme.textMuted }]}>
          A wallpaper sits over the theme background. Bubbles keep the theme colours, and the other
          person never sees your wallpaper.
        </Text>
      </ScrollView>

      {/* Tuning sheet with a live full-screen preview */}
      <Modal visible={Boolean(draft)} animationType="slide" onRequestClose={() => setDraft(null)}>
        <SafeAreaView style={styles.sheetScreen} edges={['top', 'bottom']}>
          {draft ? (
            <>
              <ChatBackground theme={chatTheme} wallpaper={draft} />
              <View style={styles.sheetHead}>
                <Pressable onPress={() => setDraft(null)} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Close preview">
                  <Ionicons name="close" size={26} color={chatTheme.id === 'dark' ? '#FFFFFF' : '#000000'} />
                </Pressable>
                <Text style={[styles.sheetTitle, { color: chatTheme.id === 'dark' ? '#FFFFFF' : '#000000' }]}>
                  Wallpaper preview
                </Text>
              </View>
              <View style={styles.sheetSpace} />
              <View style={[styles.tuning, { backgroundColor: 'rgba(255,255,255,0.94)' }]}>
                <ValueSlider label="Blur" value={draft.blur} onChange={(blur) => setDraft({ ...draft, blur })} />
                <ValueSlider label="Opacity" value={draft.opacity} onChange={(opacity) => setDraft({ ...draft, opacity })} />
                <ValueSlider
                  label="Brightness"
                  value={draft.brightness}
                  onChange={(brightness) => setDraft({ ...draft, brightness })}
                />
                <View style={styles.sheetButtons}>
                  <Pressable
                    onPress={() => setDraft(null)}
                    style={[styles.secondaryButton, { backgroundColor: '#EFEFEF' }]}
                    accessibilityRole="button">
                    <Text style={[styles.buttonText, { color: '#000000' }]}>Cancel</Text>
                  </Pressable>
                  <Pressable
                    onPress={apply}
                    style={[styles.primaryButton, { backgroundColor: '#0095F6' }]}
                    accessibilityRole="button"
                    accessibilityLabel="Apply wallpaper">
                    <Text style={[styles.buttonText, { color: '#FFFFFF' }]}>Apply</Text>
                  </Pressable>
                </View>
              </View>
            </>
          ) : null}
        </SafeAreaView>
      </Modal>

      <Notice message={notice} />
    </SafeAreaView>
  );
}

function WallpaperTile({
  item,
  active,
  onPress,
}: {
  item: Wallpaper;
  active: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress} style={{ width: 84, gap: 6 }} accessibilityRole="button" accessibilityLabel={`${item.name} wallpaper`}>
      <View
        style={[
          styles.tile,
          { borderColor: active ? theme.accent : theme.border },
        ]}>
        {item.imageUrl ? (
          <Image source={{ uri: item.imageUrl }} style={StyleSheet.absoluteFill} />
        ) : item.gradient ? (
          <>
            {item.gradient.map((color, index) => (
              <View key={color + index} style={{ flex: 1, backgroundColor: color }} />
            ))}
          </>
        ) : (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: item.color }]} />
        )}
        {active ? (
          <View style={[styles.tileCheck, { backgroundColor: theme.accent }]}>
            <Ionicons name="checkmark" size={12} color={theme.onAccent} />
          </View>
        ) : null}
      </View>
      <Text style={[styles.tileName, { color: theme.text }]} numberOfLines={1}>
        {item.name}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 16, fontWeight: '700' },
  headerAction: { paddingHorizontal: 14, minHeight: 44, justifyContent: 'center' },
  headerActionText: { fontSize: 14, fontWeight: '600' },
  previewCard: { height: 170, margin: 16, borderRadius: 16, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth },
  previewBubbles: { flex: 1, justifyContent: 'center', gap: 8, padding: 14 },
  other: { alignSelf: 'flex-start', borderRadius: 16, paddingHorizontal: 10, paddingVertical: 7 },
  own: { alignSelf: 'flex-end', borderRadius: 16, paddingHorizontal: 10, paddingVertical: 7 },
  previewNote: { fontSize: 11, paddingHorizontal: 14, paddingBottom: 10, opacity: 0.75 },
  section: { fontSize: 12, fontWeight: '600', paddingHorizontal: 16, paddingTop: 10, paddingBottom: 10, textTransform: 'uppercase', letterSpacing: 0.4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingHorizontal: 16 },
  tile: { width: 84, height: 84, borderRadius: 14, overflow: 'hidden', borderWidth: 2 },
  tileCheck: { position: 'absolute', top: 5, right: 5, width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  tileName: { fontSize: 12, fontWeight: '600' },
  customRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 16 },
  customButton: { flex: 1, minHeight: 76, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center', gap: 6 },
  customText: { fontSize: 13, fontWeight: '600' },
  editRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 16, marginTop: 12, padding: 10, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth },
  editThumb: { width: 44, height: 44, borderRadius: 8 },
  editMeta: { fontSize: 11, marginTop: 2 },
  footnote: { fontSize: 12, lineHeight: 18, padding: 16 },
  sheetScreen: { flex: 1 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', minHeight: 54 },
  sheetTitle: { fontSize: 16, fontWeight: '700' },
  sheetSpace: { flex: 1 },
  tuning: { borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingTop: 10 },
  sheetButtons: { flexDirection: 'row', gap: 10, padding: 12 },
  secondaryButton: { flex: 1, height: 48, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  primaryButton: { flex: 1, height: 48, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 14, fontWeight: '700' },
});
