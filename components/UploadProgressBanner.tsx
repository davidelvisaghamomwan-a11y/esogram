/**
 * TikTok-style upload progress banner for background uploads.
 *
 * Shows the active or most recent failed upload with a thumbnail, progress
 * percentage, slim animated-width progress bar, and dismiss button.
 * Colors come from `lib/theme.tsx`.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { TOUCH_TARGET } from '@/lib/layout';
import { useTheme } from '@/lib/theme';

export type UploadBannerStatus = 'queued' | 'preparing' | 'uploading' | 'publishing' | 'done' | 'failed';

export type UploadBannerProps = {
  visible: boolean;
  previewUri?: string | null;
  label?: string;
  progress: number;
  status: UploadBannerStatus;
  error?: string | null;
  onRetry?: () => void;
  onDismiss?: () => void;
};

export function UploadProgressBanner({
  visible,
  previewUri,
  label,
  progress,
  status,
  error,
  onRetry,
  onDismiss,
}: UploadBannerProps) {
  const theme = useTheme();
  if (!visible) return null;

  const pct = Math.max(0, Math.min(100, Math.round(progress)));
  const failed = status === 'failed';
  const done = status === 'done';

  const statusText = failed
    ? error || 'Upload failed'
    : done
      ? label || 'Posted!'
      : `${label || 'Uploading…'} ${pct}%`;

  const barColor = failed ? theme.danger : theme.accent;

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: pct }}
      style={[
        styles.container,
        { backgroundColor: theme.surface, borderColor: theme.border },
      ]}>
      <View style={styles.row}>
        <View style={[styles.thumb, { backgroundColor: theme.background }]}>
          {previewUri ? (
            <Image source={{ uri: previewUri }} style={StyleSheet.absoluteFill} contentFit="cover" />
          ) : (
            <Ionicons
              name={failed ? 'alert-circle-outline' : done ? 'checkmark-circle-outline' : 'cloud-upload-outline'}
              size={20}
              color={failed ? theme.danger : theme.textMuted}
            />
          )}
        </View>
        <View style={styles.body}>
          <Text numberOfLines={1} style={[styles.label, { color: failed ? theme.danger : theme.text }]}>
            {statusText}
          </Text>
          {!failed && !done ? (
            <View style={[styles.track, { backgroundColor: theme.border }]}>
              <View style={[styles.fill, { width: `${pct}%`, backgroundColor: barColor }]} />
            </View>
          ) : null}
        </View>
        {failed && onRetry ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Retry upload"
            onPress={onRetry}
            style={[styles.action, { backgroundColor: theme.accent }]}>
            <Text style={[styles.actionText, { color: theme.onAccent }]}>Retry</Text>
          </Pressable>
        ) : null}
        {onDismiss ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss upload status"
            onPress={onDismiss}
            style={styles.dismiss}>
            <Ionicons name="close" size={20} color={theme.textMuted} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginHorizontal: 12,
    marginVertical: 6,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    minHeight: TOUCH_TARGET,
  },
  thumb: {
    width: 36,
    height: 36,
    borderRadius: 6,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    flex: 1,
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
  },
  track: {
    height: 3,
    borderRadius: 2,
    overflow: 'hidden',
  },
  fill: {
    height: 3,
    borderRadius: 2,
  },
  action: {
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionText: {
    fontSize: 12,
    fontWeight: '700',
  },
  dismiss: {
    width: TOUCH_TARGET,
    height: TOUCH_TARGET,
    marginRight: -8,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
