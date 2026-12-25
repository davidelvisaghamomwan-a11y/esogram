import { Ionicons } from '@expo/vector-icons';
import { Image, Modal, Pressable, StyleSheet, Text, View, type ImageSourcePropType } from 'react-native';
import { useTheme } from '@/lib/theme';
import type { MediaSource } from '@/lib/feed';

export type RepostSheetMode = 'confirm' | 'remove' | 'success';

type Props = {
  visible: boolean;
  mode: RepostSheetMode;
  username: string;
  avatar?: MediaSource;
  caption?: string;
  media?: MediaSource;
  onClose: () => void;
  onConfirm: () => void;
  onRemove: () => void;
  onViewFeed?: () => void;
};

const PURPLE = '#8B5CF6';
const MAGENTA = '#D946EF';

/**
 * Repost confirmation, removal and success sheets. One component keeps the
 * wording and the round purple buttons identical in dark and light themes.
 */
export function RepostSheet({
  visible,
  mode,
  username,
  avatar,
  caption,
  media,
  onClose,
  onConfirm,
  onRemove,
  onViewFeed,
}: Props) {
  const theme = useTheme();
  const card = { backgroundColor: theme.background, borderColor: theme.border };
  const avatarSource = (typeof avatar === 'string' && avatar ? { uri: avatar } : avatar) as ImageSourcePropType | undefined;
  const mediaSource = (typeof media === 'string' && media ? { uri: media } : media) as ImageSourcePropType | undefined;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={[styles.sheet, card]} accessibilityViewIsModal>
          <View style={styles.handle} />
          {mode === 'success' ? (
            <>
              <View style={[styles.badge, { borderColor: PURPLE }]}>
                <Ionicons name="checkmark" size={46} color={PURPLE} />
              </View>
              <Text style={[styles.title, { color: theme.text }]}>Reposted!</Text>
              <Text style={[styles.message, { color: theme.textMuted }]}>
                This post is now in your feed.
              </Text>
              <Pressable
                style={[styles.primary, { backgroundColor: PURPLE }]}
                onPress={onViewFeed ?? onClose}
                accessibilityRole="button"
                accessibilityLabel="View in Feed">
                <Text style={styles.primaryText}>View in Feed</Text>
              </Pressable>
            </>
          ) : mode === 'remove' ? (
            <>
              <View style={styles.iconRow}>
                <Ionicons name="repeat" size={42} color={PURPLE} />
              </View>
              <Text style={[styles.title, { color: theme.text }]}>Remove repost?</Text>
              <Text style={[styles.message, { color: theme.textMuted }]}>
                This post will be removed from your feed and Reposts tab. The original post stays on @{username}&apos;s profile.
              </Text>
              <Pressable
                style={[styles.primary, { backgroundColor: '#EF4444' }]}
                onPress={onRemove}
                accessibilityRole="button"
                accessibilityLabel="Remove repost">
                <Text style={styles.primaryText}>Remove repost</Text>
              </Pressable>
              <Pressable style={[styles.secondary, { borderColor: theme.border }]} onPress={onClose}
                accessibilityRole="button" accessibilityLabel="Cancel">
                <Text style={[styles.secondaryText, { color: theme.text }]}>Cancel</Text>
              </Pressable>
            </>
          ) : (
            <>
              <View style={styles.iconRow}>
                <Ionicons name="repeat" size={46} color={PURPLE} />
                <Ionicons name="sparkles" size={18} color={MAGENTA} style={styles.sparkle} />
              </View>
              <Text style={[styles.title, { color: theme.text }]}>Repost this post?</Text>
              <Text style={[styles.message, { color: theme.textMuted }]}>
                It will appear in your feed with the original creator&apos;s name.
              </Text>
              <View style={[styles.origin, { borderColor: theme.border }]}>
                {avatarSource ? <Image source={avatarSource} style={styles.avatar} /> : null}
                <View style={styles.originText}>
                  <Text style={[styles.from, { color: theme.textMuted }]}>From</Text>
                  <Text style={[styles.username, { color: theme.text }]} numberOfLines={1}>@{username}</Text>
                </View>
                {mediaSource && mode === 'confirm' ? (
                  <Image source={mediaSource} style={styles.preview} />
                ) : null}
              </View>
              {caption ? (
                <Text style={[styles.caption, { color: theme.textMuted }]} numberOfLines={2}>
                  {caption}
                </Text>
              ) : null}
              <Pressable
                style={[styles.primary, { backgroundColor: PURPLE }]}
                onPress={onConfirm}
                accessibilityRole="button"
                accessibilityLabel="Repost">
                <Text style={styles.primaryText}>Repost</Text>
              </Pressable>
              <Pressable style={[styles.secondary, { borderColor: theme.border }]} onPress={onClose}
                accessibilityRole="button" accessibilityLabel="Cancel">
                <Text style={[styles.secondaryText, { color: theme.text }]}>Cancel</Text>
              </Pressable>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.62)', justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: 1,
    paddingHorizontal: 24,
    paddingTop: 10,
    paddingBottom: 34,
    alignItems: 'center',
  },
  handle: { width: 42, height: 4, borderRadius: 2, backgroundColor: 'rgba(150,150,150,0.45)', marginBottom: 22 },
  iconRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 16 },
  sparkle: { marginLeft: 4, marginTop: -18 },
  badge: {
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 5,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  title: { fontSize: 24, fontWeight: '800', textAlign: 'center', marginBottom: 10 },
  message: { fontSize: 15, lineHeight: 22, textAlign: 'center', marginBottom: 20 },
  origin: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'stretch',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 16,
    padding: 10,
    marginBottom: 10,
  },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  originText: { flex: 1, marginLeft: 12 },
  from: { fontSize: 12 },
  username: { fontSize: 15, fontWeight: '700' },
  preview: { width: 44, height: 44, borderRadius: 10 },
  caption: { fontSize: 13, alignSelf: 'stretch', marginBottom: 16 },
  primary: {
    alignSelf: 'stretch',
    minHeight: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  primaryText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  secondary: {
    alignSelf: 'stretch',
    minHeight: 52,
    borderRadius: 26,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },
  secondaryText: { fontSize: 16, fontWeight: '600' },
});
