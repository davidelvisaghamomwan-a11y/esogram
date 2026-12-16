/**
 * Esogram STORY — LINK STICKER Page (new design, MAIN).
 *
 *   ┌──────────────────────────────────┐
 *   │ <        Add link          (?)   │
 *   ├──────────────────────────────────┤
 *   │  ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐    │
 *   │  │        (camera)          │    │  EMPTY user photo placeholder
 *   │  │ USER PHOTO WILL GO HERE  │    │  + DARK BLUE #1E3A8A link pill:
 *   │  │         - EMPTY -        │    │    white chain icon, white text,
 *   │  │  ( 🔗 Visit Website → )  │    │    white arrow right
 *   │  └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘    │
 *   │ ┌──────────────────────────────┐ │
 *   │ │ URL  [ 🔗 https://example… ] │ │  white inputs, #E5E7EB border,
 *   │ │ Sticker Text [ T Visit Web… ]│ │  BLUE #2196F3 icons
 *   │ │ Show Link Preview       (ON) │ │  BLUE #2196F3 toggle, white circle
 *   │ │ [          Done            ] │ │  DARK BLUE #1E3A8A, white text
 *   │ └──────────────────────────────┘ │
 *   └──────────────────────────────────┘
 *
 * No photo is hardcoded: the top box is empty unless the user's own photo URI
 * is passed. The preview updates live. The URL must start with https:// (it is
 * added automatically); an invalid link shows "Enter a valid link." Done saves
 * linkSticker = { url, text, showPreview, x: 0.5, y: 0.4, style: 'darkblue' }
 * to the shared sticker draft and returns to the Story Editor. Back cancels.
 */
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { addStoryStickerDraft } from '../navigation/storyStickerDraft';
import { fonts2026 } from '../theme/fonts2026';

const WHITE = '#FFFFFF';
const BLACK = '#111111';
const MUTED = '#6B7280';
const DARK_BLUE = '#1E3A8A';
const BLUE = '#2196F3';
const PLACEHOLDER_BG = '#F3F4F6';
const PLACEHOLDER_BORDER = '#C4C9D0';
const INPUT_BORDER = '#E5E7EB';
const TOGGLE_OFF = '#D1D5DB';

function uid() {
  return `link-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

/** Adds https:// when missing and checks the link is valid. */
function normalizeUrl(raw: string): { url: string; valid: boolean } {
  let value = raw.trim();
  if (!value) return { url: '', valid: false };
  if (/^http:\/\//i.test(value)) value = `https://${value.slice(7)}`;
  else if (!/^https:\/\//i.test(value)) value = `https://${value}`;
  const valid = /^https:\/\/[^\s/$.?#][^\s]*\.[^\s]{2,}$/i.test(value);
  return { url: value, valid };
}

function domainOf(url: string): string {
  try {
    return url.replace(/^https?:\/\//i, '').split('/')[0] || url;
  } catch {
    return url;
  }
}

export default function StoryLinkSticker() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ photoUri?: string }>();
  const userSelectedPhoto = typeof params.photoUri === 'string' && params.photoUri ? params.photoUri : null;

  const [rawUrl, setRawUrl] = useState('https://example.com');
  const [text, setText] = useState('Visit Website');
  const [showPreview, setShowPreview] = useState(true);

  const normalized = useMemo(() => normalizeUrl(rawUrl), [rawUrl]);
  const showError = rawUrl.trim().length > 0 && !normalized.valid;
  const previewText = text.trim() || 'Visit Website';
  const previewUrl = normalized.valid ? normalized.url : 'https://example.com';

  const onClose = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/story/stickers' as never);
  };

  const onDone = () => {
    if (!normalized.valid) return;
    addStoryStickerDraft({
      id: uid(),
      type: 'link',
      emoji: '🔗',
      label: previewText,
      x: 0.5,
      y: 0.4,
      scale: 1,
      style: 'darkblue',
      url: normalized.url,
      text: previewText,
      showPreview,
    });
    if (router.canGoBack()) router.back();
    else router.replace('/story/editor' as never);
  };

  return (
    <KeyboardAvoidingView
      style={[styles.root, { paddingTop: insets.top }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {/* Top bar: back, Add link, help */}
      <View style={styles.topBar}>
        <Pressable
          style={styles.topBtn}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Back without adding link">
          <Ionicons name="chevron-back" size={28} color={BLACK} />
        </Pressable>
        <Text style={styles.topTitle}>Add link</Text>
        <View style={styles.topBtn}>
          <Ionicons name="help-circle-outline" size={26} color={BLACK} />
        </View>
      </View>

      {/* Top: empty user photo placeholder + dark blue link sticker */}
      <View style={styles.photoArea}>
        <View style={styles.photoBox}>
          {userSelectedPhoto ? (
            <Image source={{ uri: userSelectedPhoto }} style={styles.userPhoto} resizeMode="cover" />
          ) : (
            <View style={styles.emptyPhoto} pointerEvents="none">
              <Ionicons name="camera-outline" size={60} color="#AEB4BD" />
              <Text style={styles.emptyPhotoText}>{'USER PHOTO WILL GO HERE -\nEMPTY'}</Text>
            </View>
          )}

          {/* Dark blue link pill on top, center */}
          <View style={styles.stickerWrap} pointerEvents="none">
            <View style={styles.stickerPill}>
              <Ionicons name="link" size={24} color={WHITE} />
              <Text style={styles.stickerText} numberOfLines={1}>
                {previewText}
              </Text>
              <Ionicons name="arrow-forward" size={22} color={WHITE} />
            </View>
            {showPreview ? (
              <View style={styles.previewCard}>
                <View style={styles.previewThumb}>
                  <Ionicons name="globe-outline" size={22} color="#9CA3AF" />
                </View>
                <View style={styles.previewTextCol}>
                  <Text style={styles.previewTitle} numberOfLines={1}>
                    {domainOf(previewUrl)}
                  </Text>
                  <Text style={styles.previewUrl} numberOfLines={1}>
                    {previewUrl}
                  </Text>
                </View>
              </View>
            ) : null}
          </View>
        </View>
      </View>

      {/* Bottom sheet: URL, Sticker Text, toggle, Done */}
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 12 }]}>
        <View style={styles.handle} />

        <Text style={styles.fieldLabel}>URL</Text>
        <View style={[styles.inputWrap, showError ? styles.inputError : null]}>
          <Ionicons name="link" size={20} color={BLUE} />
          <TextInput
            value={rawUrl}
            onChangeText={setRawUrl}
            placeholder="https://example.com"
            placeholderTextColor={MUTED}
            style={styles.input}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            accessibilityLabel="URL"
          />
        </View>
        {showError ? <Text style={styles.errorText}>Enter a valid link.</Text> : null}

        <Text style={styles.fieldLabel}>Sticker Text</Text>
        <View style={styles.inputWrap}>
          <Text style={styles.textIcon}>T</Text>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="Visit Website"
            placeholderTextColor={MUTED}
            style={styles.input}
            maxLength={30}
            accessibilityLabel="Sticker text"
          />
        </View>

        <View style={styles.toggleRow}>
          <Text style={styles.toggleLabel}>Show Link Preview</Text>
          <Switch
            value={showPreview}
            onValueChange={setShowPreview}
            trackColor={{ false: TOGGLE_OFF, true: BLUE }}
            thumbColor={WHITE}
            ios_backgroundColor={TOGGLE_OFF}
            accessibilityLabel="Show Link Preview"
          />
        </View>

        <Pressable
          style={[styles.doneButton, normalized.valid ? null : styles.disabled]}
          onPress={onDone}
          disabled={!normalized.valid}
          accessibilityRole="button"
          accessibilityLabel="Done, add link sticker">
          <Text style={styles.doneButtonText}>Done</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: WHITE },
  disabled: { opacity: 0.45 },
  topBar: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
  },
  topBtn: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  topTitle: { color: BLACK, fontSize: 19, fontFamily: fonts2026.sansBold },
  photoArea: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 12 },
  photoBox: {
    height: 300,
    borderRadius: 20,
    backgroundColor: PLACEHOLDER_BG,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: PLACEHOLDER_BORDER,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  userPhoto: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  emptyPhoto: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 20,
    marginTop: -90,
  },
  emptyPhotoText: {
    color: '#9CA3AF',
    fontSize: 15,
    lineHeight: 20,
    textAlign: 'center',
    letterSpacing: 0.3,
    fontFamily: fonts2026.sansMedium,
  },
  stickerWrap: {
    position: 'absolute',
    bottom: 28,
    width: '86%',
    alignItems: 'center',
    gap: 8,
  },
  stickerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: DARK_BLUE,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 26,
    shadowColor: '#000000',
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 5,
    maxWidth: '100%',
  },
  stickerText: {
    color: WHITE,
    fontSize: 19,
    fontFamily: fonts2026.sansBold,
    flexShrink: 1,
  },
  previewCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: WHITE,
    borderRadius: 10,
    padding: 6,
    paddingRight: 10,
    maxWidth: '92%',
    shadowColor: '#000000',
    shadowOpacity: 0.12,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  previewThumb: {
    width: 34,
    height: 34,
    borderRadius: 6,
    backgroundColor: '#E5E7EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewTextCol: { flexShrink: 1 },
  previewTitle: { color: BLACK, fontSize: 12, fontFamily: fonts2026.sansBold },
  previewUrl: { color: MUTED, fontSize: 10, fontFamily: fonts2026.sans },
  sheet: {
    flex: 1,
    backgroundColor: WHITE,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 16,
    paddingTop: 8,
    shadowColor: '#000000',
    shadowOpacity: 0.1,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: -4 },
    elevation: 10,
  },
  handle: {
    alignSelf: 'center',
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#D1D5DB',
    marginBottom: 8,
  },
  fieldLabel: { color: MUTED, fontSize: 13, marginTop: 8, marginBottom: 5, fontFamily: fonts2026.sans },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: INPUT_BORDER,
    backgroundColor: WHITE,
    paddingHorizontal: 12,
  },
  inputError: { borderColor: '#EF4444' },
  input: {
    flex: 1,
    color: BLACK,
    fontSize: 16,
    fontFamily: fonts2026.sans,
    paddingVertical: 0,
  },
  textIcon: { color: BLUE, fontSize: 19, fontFamily: fonts2026.sansBold, width: 18, textAlign: 'center' },
  errorText: { color: '#EF4444', fontSize: 13, marginTop: 5, fontFamily: fonts2026.sans },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 16,
    paddingVertical: 4,
  },
  toggleLabel: { color: BLACK, fontSize: 17, fontFamily: fonts2026.sans },
  doneButton: {
    height: 52,
    borderRadius: 12,
    backgroundColor: DARK_BLUE,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 14,
  },
  doneButtonText: { color: WHITE, fontSize: 18, fontFamily: fonts2026.sansBold },
});
