/**
 * Add Link sticker — /create/story/link?uri=…&kind=…
 *
 * The address and the sticker text are typed here. The Worker refuses any URL
 * that does not start with https. The preview shows the pill as the story does.
 */
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { LinkSticker } from '@/components/LinkSticker';
import { StickerCreateShell } from '@/components/story/StickerCreateShell';
import { BRAND_FONT, useBrandFont } from '@/lib/brandFont';
import { newStoryLink, setLinkDraft } from '@/lib/stickerDrafts';
import { useTheme } from '@/lib/theme';

const DEFAULT_URL = 'https://www.example.com/summer-sale';

export default function AddLinkStoryScreen() {
  const router = useRouter();
  const colors = useTheme();
  const brandFontReady = useBrandFont();
  const bold = brandFontReady ? { fontFamily: BRAND_FONT } : null;
  const params = useLocalSearchParams<{ uri?: string; kind?: string }>();
  const uri = typeof params.uri === 'string' ? params.uri : '';

  const [linkUrl, setLinkUrl] = useState(DEFAULT_URL);
  const [linkText, setLinkText] = useState('Visit Website');

  const httpsOk = /^https:\/\/.+/i.test(linkUrl.trim());
  const canSave = httpsOk && linkText.trim().length > 0;

  const done = () => {
    if (!canSave) return;
    setLinkDraft(uri, newStoryLink(linkUrl, linkText));
    if (router.canGoBack()) router.back();
    else router.replace('/story/editor');
  };

  return (
    <StickerCreateShell
      title="Add Link"
      uri={uri}
      canSave={canSave}
      onDone={done}
      preview={
        <LinkSticker
          text={linkText || 'Visit Website'}
          url={linkUrl}
          preview
          compact
          style={styles.previewSticker}
        />
      }
    >
      <Text style={[styles.label, { color: colors.text }]}>Link</Text>
      <TextInput
        value={linkUrl}
        onChangeText={setLinkUrl}
        placeholder="Add link"
        placeholderTextColor={colors.textMuted}
        style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.input }]}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        accessibilityLabel="Link address"
      />
      {!httpsOk ? (
        <Text style={[styles.warning, { color: colors.danger }]}>A link must start with https://</Text>
      ) : null}

      <Text style={[styles.label, { color: colors.text }]}>Sticker text</Text>
      <TextInput
        value={linkText}
        onChangeText={setLinkText}
        placeholder="Sticker text"
        placeholderTextColor={colors.textMuted}
        style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.input }]}
        maxLength={30}
        accessibilityLabel="Sticker text"
      />

      <Text style={[styles.note, { color: colors.textMuted }]}>Links open in browser</Text>
      <Text style={[styles.hint, bold, { color: colors.textMuted }]}>You can add only 1 Link per Story</Text>
    </StickerCreateShell>
  );
}

const styles = StyleSheet.create({
  previewSticker: { maxWidth: 260 },
  label: { fontSize: 15, fontWeight: '600' },
  input: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    fontSize: 16,
  },
  warning: { fontSize: 13 },
  note: { fontSize: 14 },
  hint: { fontSize: 13, fontWeight: '600' },
});
