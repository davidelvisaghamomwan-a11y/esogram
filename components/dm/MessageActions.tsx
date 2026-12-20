/**
 * The long-press pop-up for a message.
 *
 * Six reactions sit in one bar (Instagram picks one reaction per person), and
 * the actions below the bar are the ones the message allows: reply, copy,
 * forward, pin, star, edit (own text), unsend (own), delete and report.
 *
 * The card scales in from 0.92, so the bar feels like it comes from the bubble
 * instead of from the screen edge.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef } from 'react';
import { Animated, Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useTheme } from '@/lib/theme';
import { DM_EMOJIS, type DmMessage } from '@/lib/dmData';

type Action = {
  key: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  destructive?: boolean;
  onPress: () => void;
};

export function MessageActions({
  visible,
  message,
  mine,
  onClose,
  onReact,
  onReply,
  onCopy,
  onForward,
  onPin,
  onStar,
  onEdit,
  onUnsend,
  onDelete,
  onReport,
  onTranscribe,
  myReaction,
}: {
  visible: boolean;
  message: DmMessage | null;
  mine: boolean;
  onClose: () => void;
  onReact: (emoji: string) => void;
  onReply: () => void;
  onCopy: () => void;
  onForward: () => void;
  onPin: () => void;
  onStar: () => void;
  onEdit: () => void;
  onUnsend: () => void;
  onDelete: () => void;
  onReport: () => void;
  /** Voice messages only: show or hide the transcription. */
  onTranscribe?: () => void;
  /** The emoji this account already picked, if any. */
  myReaction?: string;
}) {
  const theme = useTheme();
  const scale = useRef(new Animated.Value(0.92)).current;
  const fade = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) return;
    scale.setValue(0.92);
    fade.setValue(0);
    Animated.parallel([
      Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 26, bounciness: 8 }),
      Animated.timing(fade, { toValue: 1, duration: 130, useNativeDriver: true }),
    ]).start();
  }, [visible, fade, scale]);

  if (!message) return null;

  const actions: Action[] = [
    { key: 'reply', label: 'Reply', icon: 'arrow-undo-outline', onPress: onReply },
    ...(onTranscribe && message.kind === 'voice' && !message.deleted
      ? [{ key: 'transcribe', label: 'Transcribe voice message', icon: 'text-outline' as const, onPress: onTranscribe }]
      : []),
    {
      key: 'copy',
      label: 'Copy text',
      icon: 'copy-outline',
      onPress: onCopy,
    },
    { key: 'forward', label: 'Forward', icon: 'arrow-redo-outline', onPress: onForward },
    { key: 'pin', label: message.pinned ? 'Unpin message' : 'Pin message', icon: 'pin-outline', onPress: onPin },
    { key: 'star', label: message.starred ? 'Remove star' : 'Star message', icon: 'star-outline', onPress: onStar },
  ];
  if (mine && message.kind === 'text' && !message.deleted) {
    actions.push({ key: 'edit', label: 'Edit message', icon: 'create-outline', onPress: onEdit });
  }
  if (mine && !message.deleted) {
    actions.push({ key: 'unsend', label: 'Unsend message', icon: 'close-circle-outline', destructive: true, onPress: onUnsend });
  }
  actions.push(
    { key: 'delete', label: 'Delete for you', icon: 'trash-outline', destructive: true, onPress: onDelete },
    { key: 'report', label: 'Report', icon: 'flag-outline', destructive: true, onPress: onReport }
  );

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <Animated.View style={[styles.root, { opacity: fade }]}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
        <Animated.View
          style={[
            styles.card,
            {
              backgroundColor: theme.elevated,
              borderColor: theme.border,
              transform: [{ scale }],
            },
          ]}>
          <View style={[styles.reactionBar, { borderBottomColor: theme.border }]}>
            {DM_EMOJIS.map((emoji) => {
              const chosen = myReaction === emoji;
              return (
                <Pressable
                  key={emoji}
                  onPress={() => onReact(emoji)}
                  style={[styles.reactionButton, chosen ? { backgroundColor: theme.surface } : null]}
                  accessibilityRole="button"
                  accessibilityLabel={`React ${emoji}`}>
                  <Text style={styles.reactionEmoji}>{emoji}</Text>
                </Pressable>
              );
            })}
          </View>
          <ScrollView style={{ maxHeight: 340 }} bounces={false}>
            {actions.map((action) => (
              <Pressable
                key={action.key}
                onPress={() => {
                  onClose();
                  setTimeout(action.onPress, 120);
                }}
                style={({ pressed }) => [
                  styles.action,
                  { backgroundColor: pressed ? theme.surface : 'transparent' },
                ]}
                accessibilityRole="button"
                accessibilityLabel={action.label}>
                <Ionicons
                  name={action.icon}
                  size={21}
                  color={action.destructive ? theme.danger : theme.text}
                />
                <Text
                  style={[
                    styles.actionLabel,
                    { color: action.destructive ? theme.danger : theme.text },
                  ]}>
                  {action.label}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.45)' },
  card: {
    marginHorizontal: 10,
    marginBottom: 20,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    alignSelf: 'center',
    width: '94%',
    maxWidth: 460,
  },
  reactionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  reactionButton: { borderRadius: 22, padding: 8 },
  reactionEmoji: { fontSize: 24 },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 50,
    paddingHorizontal: 18,
  },
  actionLabel: { fontSize: 15 },
});
