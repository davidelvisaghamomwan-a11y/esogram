/**
 * Video capture controls.
 * Record button, duration display, save/share options.
 */
import React from 'react';
import { StyleSheet, View, Text, Pressable, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/lib/theme';

interface CaptureControlsProps {
  isRecording: boolean;
  duration: number;
  isProcessing: boolean;
  error: string | null;
  onStartCapture: () => void;
  onStopCapture: () => void;
  onSaveVideo: () => void;
  onShareVideo: () => void;
  hasVideo: boolean;
}

export function CaptureControls({
  isRecording,
  duration,
  isProcessing,
  error,
  onStartCapture,
  onStopCapture,
  onSaveVideo,
  onShareVideo,
  hasVideo,
}: CaptureControlsProps) {
  const theme = useTheme();

  const formatDuration = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <View style={styles.container}>
      {/* Error message */}
      {error && (
        <View style={[styles.error, { backgroundColor: 'rgba(255,59,48,0.1)' }]}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      )}

      {/* Duration display */}
      {isRecording && (
        <View style={styles.durationContainer}>
          <View style={styles.recordingDot} />
          <Text style={styles.durationText}>{formatDuration(duration)}</Text>
        </View>
      )}

      {/* Main controls */}
      <View style={styles.controls}>
        {/* Save/Share buttons (shown after recording) */}
        {hasVideo && !isRecording && !isProcessing && (
          <View style={styles.postControls}>
            <Pressable
              onPress={onSaveVideo}
              style={[styles.actionButton, { backgroundColor: theme.surface }]}>
              <Ionicons name="download-outline" size={24} color={theme.text} />
              <Text style={[styles.actionText, { color: theme.text }]}>Save</Text>
            </Pressable>

            <Pressable
              onPress={onShareVideo}
              style={[styles.actionButton, { backgroundColor: theme.surface }]}>
              <Ionicons name="share-outline" size={24} color={theme.text} />
              <Text style={[styles.actionText, { color: theme.text }]}>Share</Text>
            </Pressable>
          </View>
        )}

        {/* Record button */}
        <Pressable
          onPress={isRecording ? onStopCapture : onStartCapture}
          disabled={isProcessing}
          style={[
            styles.recordButton,
            isRecording && styles.recordButtonActive,
            isProcessing && styles.recordButtonDisabled,
          ]}>
          {isProcessing ? (
            <ActivityIndicator size="large" color="#FFFFFF" />
          ) : isRecording ? (
            <View style={styles.stopIcon} />
          ) : (
            <View style={styles.recordIcon} />
          )}
        </Pressable>

        {/* Label */}
        <Text style={[styles.label, { color: theme.textMuted }]}>
          {isProcessing
            ? 'Processing...'
            : isRecording
            ? 'Tap to stop'
            : 'Tap to record'}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  error: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    marginBottom: 12,
  },
  errorText: {
    color: '#FF3B30',
    fontSize: 12,
    textAlign: 'center',
  },
  durationContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
    gap: 8,
  },
  recordingDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#FF3B30',
  },
  durationText: {
    color: '#FF3B30',
    fontSize: 16,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  controls: {
    alignItems: 'center',
    gap: 8,
  },
  postControls: {
    flexDirection: 'row',
    gap: 16,
    marginBottom: 12,
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 24,
  },
  actionText: {
    fontSize: 14,
    fontWeight: '500',
  },
  recordButton: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#FF3B30',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 4,
    borderColor: '#FFFFFF',
  },
  recordButtonActive: {
    backgroundColor: '#FFFFFF',
    borderColor: '#FF3B30',
  },
  recordButtonDisabled: {
    opacity: 0.5,
  },
  recordIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
  },
  stopIcon: {
    width: 24,
    height: 24,
    borderRadius: 4,
    backgroundColor: '#FF3B30',
  },
  label: {
    fontSize: 12,
    fontWeight: '500',
  },
});