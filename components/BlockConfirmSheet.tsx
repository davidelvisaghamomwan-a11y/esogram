/**
 * The Block confirmation.
 *
 * Instagram asks before a block and offers one checkbox: "Also unfollow".
 * The checkbox is on by default, because a block already removes the follow in
 * both directions; turning it off keeps the follow edge for after an unblock.
 *
 * Used by the profile menu, comment sheet, post menu and DM header. Every
 * caller gets the same copy and the same red action, so the words never drift.
 */
import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/lib/theme';
import { BLOCK_DESCRIPTION, type BlockReason } from '@/lib/mockBlocked';
import { useBlockedStore } from '@/store/blockedStore';
import { useBlockMuteStore } from '@/store/blockMuteStore';

const REASONS: BlockReason[] = ['Spam', 'Harassment', 'Other'];

const BLOCK_FACTS = [
  "They won't see your profile",
  "They can't DM you",
  "They won't be notified",
];

export function BlockConfirmSheet({
  visible,
  username,
  reason: initialReason,
  onClose,
  onBlocked,
}: {
  visible: boolean;
  username: string;
  reason?: BlockReason;
  onClose: () => void;
  onBlocked?: () => void;
}) {
  const theme = useTheme();
  const defaultUnfollow = useBlockedStore((state) => state.blockAndUnfollowByDefault);
  const blockUser = useBlockMuteStore((state) => state.blockUser);
  const [alsoUnfollow, setAlsoUnfollow] = useState(defaultUnfollow);
  const [reason, setReason] = useState<BlockReason>(initialReason ?? 'Other');

  // Each open starts from the saved default, not from the last choice.
  useEffect(() => {
    if (visible) {
      setAlsoUnfollow(defaultUnfollow);
      setReason(initialReason ?? 'Other');
    }
  }, [defaultUnfollow, initialReason, visible]);

  const confirm = () => {
    blockUser(username, { reason, alsoUnfollow });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    onClose();
    onBlocked?.();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.card, { backgroundColor: theme.background }]}>
          <Text style={[styles.title, { color: theme.text }]} numberOfLines={2}>
            Block @{username}?
          </Text>
          <Text style={[styles.body, { color: theme.textMuted }]}>{BLOCK_DESCRIPTION}</Text>

          <View style={styles.facts}>
            {BLOCK_FACTS.map((fact) => (
              <View key={fact} style={styles.fact}>
                <Ionicons name="checkmark-circle" size={16} color="#FF3040" />
                <Text style={[styles.factText, { color: theme.text }]}>{fact}</Text>
              </View>
            ))}
          </View>

          <Pressable
            onPress={() => setAlsoUnfollow((value) => !value)}
            style={styles.checkRow}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: alsoUnfollow }}
            accessibilityLabel={`Also unfollow ${username}`}>
            <View
              style={[
                styles.checkbox,
                {
                  borderColor: alsoUnfollow ? theme.accent : theme.border,
                  backgroundColor: alsoUnfollow ? theme.accent : 'transparent',
                },
              ]}>
              {alsoUnfollow ? <Ionicons name="checkmark" size={14} color={theme.onAccent} /> : null}
            </View>
            <Text style={[styles.checkLabel, { color: theme.text }]}>Also unfollow @{username}</Text>
          </Pressable>

          <View style={styles.reasons}>
            {REASONS.map((item) => {
              const active = reason === item;
              return (
                <Pressable
                  key={item}
                  onPress={() => setReason(item)}
                  style={[
                    styles.reason,
                    {
                      borderColor: active ? theme.text : theme.border,
                      backgroundColor: active ? theme.surface : 'transparent',
                    },
                  ]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={`Reason ${item}`}>
                  <Text style={[styles.reasonText, { color: active ? theme.text : theme.textMuted }]}>
                    {item}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={[styles.divider, { backgroundColor: theme.border }]} />
          <View style={styles.actions}>
            <Pressable
              onPress={onClose}
              style={styles.action}
              accessibilityRole="button"
              accessibilityLabel="Cancel">
              <Text style={[styles.actionText, { color: theme.text }]}>Cancel</Text>
            </Pressable>
            <View style={[styles.dividerV, { backgroundColor: theme.border }]} />
            <Pressable
              onPress={confirm}
              style={styles.action}
              accessibilityRole="button"
              accessibilityLabel={`Block ${username}`}>
              <Text style={[styles.actionText, { color: '#FF3040', fontWeight: '700' }]}>Block</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: { width: '100%', maxWidth: 340, borderRadius: 14, overflow: 'hidden' },
  title: { fontSize: 17, fontWeight: '700', textAlign: 'center', paddingTop: 20, paddingHorizontal: 20 },
  body: { fontSize: 13.5, lineHeight: 19, textAlign: 'center', paddingHorizontal: 20, paddingTop: 8 },
  facts: { paddingHorizontal: 20, paddingTop: 12, gap: 6 },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  factText: { fontSize: 13, flex: 1 },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 20,
    paddingTop: 16,
    minHeight: 44,
  },
  checkbox: { width: 20, height: 20, borderRadius: 4, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  checkLabel: { fontSize: 14, flex: 1 },
  reasons: { flexDirection: 'row', gap: 8, paddingHorizontal: 20, paddingTop: 12, flexWrap: 'wrap' },
  reason: { borderRadius: 8, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 5 },
  reasonText: { fontSize: 12, fontWeight: '600' },
  divider: { height: StyleSheet.hairlineWidth, marginTop: 18 },
  actions: { flexDirection: 'row', minHeight: 50 },
  action: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 50 },
  actionText: { fontSize: 15, fontWeight: '600' },
  dividerV: { width: StyleSheet.hairlineWidth },
});
