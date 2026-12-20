/**
 * The profile QR code.
 *
 * A full-screen sheet with the code, the handle beneath it and two actions:
 * Share QR sends the profile link, Save QR puts the picture in the photo
 * library (a download on web). The picture is a real QR: `lib/qrPng` builds
 * the module grid and writes the PNG bytes, so one scan opens the profile.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import {
  Image,
  Modal,
  Platform,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { qrPngBase64, qrPngDataUrl } from '@/lib/qrPng';

export function ProfileQrSheet({
  visible,
  username,
  displayName,
  avatar,
  bio,
  link,
  onClose,
  onNotice,
}: {
  visible: boolean;
  username: string;
  displayName: string;
  avatar: string;
  bio: string;
  /** The link the code holds, e.g. https://esogram.app/profile/emma.jones */
  link: string;
  onClose: () => void;
  onNotice: (message: string) => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  const [uri, setUri] = useState('');

  // The picture is built once each time the sheet opens.
  useEffect(() => {
    if (!visible) return;
    let alive = true;
    void qrPngDataUrl(link, 9).then((next) => {
      if (alive) setUri(next);
    });
    return () => {
      alive = false;
    };
  }, [link, visible]);

  const share = async () => {
    try {
      await Share.share({
        message: `${displayName} (@${username}) on Esogram\n${link}`,
        url: link,
      });
    } catch {
      onNotice('Could not open the share sheet.');
    }
  };

  const save = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const base64 = await qrPngBase64(link, 9);
      if (Platform.OS === 'web') {
        const anchor = document.createElement('a');
        anchor.href = `data:image/png;base64,${base64}`;
        anchor.download = `esogram-${username}.png`;
        anchor.click();
        onNotice('QR code saved');
        return;
      }
      const { File, Paths } = await import('expo-file-system');
      const MediaLibrary = await import('expo-media-library');
      const permission = await MediaLibrary.requestPermissionsAsync();
      if (!permission.granted) {
        onNotice('Allow photo access to save the QR code.');
        return;
      }
      const file = new File(Paths.cache, `esogram-${username}.png`);
      if (file.exists) file.delete();
      file.create();
      file.write(base64);
      await MediaLibrary.saveToLibraryAsync(file.uri);
      onNotice('QR code saved to your photos');
    } catch {
      onNotice('Could not save the QR code.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent={false} onRequestClose={onClose}>
      <View
        style={[
          styles.screen,
          { backgroundColor: theme.background, paddingTop: insets.top + 6 },
        ]}>
        <View style={styles.header}>
          <Pressable
            onPress={onClose}
            style={styles.headerButton}
            accessibilityRole="button"
            accessibilityLabel="Close QR code">
            <Ionicons name="close" size={26} color={theme.text} />
          </Pressable>
          <Text style={[styles.title, { color: theme.text }]}>QR code</Text>
          <View style={styles.headerButton} />
        </View>

        <View style={styles.body}>
          <View style={[styles.card, { borderColor: theme.border }]}>
            {uri ? (
              <Image
                source={{ uri }}
                style={styles.code}
                resizeMode="contain"
                accessibilityLabel={`QR code for @${username}`}
              />
            ) : (
              <View style={styles.code} />
            )}
            <View style={styles.person}>
              <Image
                source={{ uri: avatar }}
                style={[styles.avatar, { backgroundColor: theme.skeleton }]}
              />
              <View style={styles.personText}>
                <Text style={[styles.username, { color: theme.text }]} numberOfLines={1}>
                  {username}
                </Text>
                <Text style={[styles.meta, { color: theme.textMuted }]} numberOfLines={2}>
                  {bio || displayName}
                </Text>
              </View>
            </View>
          </View>

          <Text style={[styles.hint, { color: theme.textMuted }]}>
            Scan this code with a camera to open the profile.
          </Text>
        </View>

        <View style={[styles.actions, { paddingBottom: insets.bottom + 16 }]}>
          <Pressable
            onPress={() => void share()}
            accessibilityRole="button"
            accessibilityLabel="Share QR"
            style={({ pressed }) => [
              styles.button,
              { backgroundColor: theme.accent, opacity: pressed ? 0.8 : 1 },
            ]}>
            <Ionicons name="share-outline" size={18} color={theme.onAccent} />
            <Text style={[styles.buttonText, { color: theme.onAccent }]}>Share QR</Text>
          </Pressable>
          <Pressable
            onPress={() => void save()}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel="Save QR"
            style={({ pressed }) => [
              styles.button,
              { backgroundColor: theme.surface, opacity: pressed || busy ? 0.7 : 1 },
            ]}>
            <Ionicons name="download-outline" size={18} color={theme.text} />
            <Text style={[styles.buttonText, { color: theme.text }]}>Save QR</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingHorizontal: 4 },
  headerButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '700' },
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, gap: 16 },
  card: {
    width: '100%',
    maxWidth: 340,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 18,
    alignItems: 'center',
    paddingVertical: 18,
    paddingHorizontal: 18,
    gap: 14,
  },
  code: { width: 240, height: 240 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 10, alignSelf: 'stretch' },
  avatar: { width: 42, height: 42, borderRadius: 21 },
  personText: { flex: 1, minWidth: 0 },
  username: { fontSize: 15, fontWeight: '700' },
  meta: { fontSize: 12, lineHeight: 16, marginTop: 1 },
  hint: { fontSize: 13, textAlign: 'center' },
  actions: { paddingHorizontal: 24, gap: 10 },
  button: {
    minHeight: 48,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  buttonText: { fontSize: 15, fontWeight: '700' },
});
