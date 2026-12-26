import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useTheme } from '@/lib/theme';

/** A staff removal needs a reason the author can read in Activity. */
export function ModerationDeleteDialog({ visible, username, kind = 'post', onClose, onDelete }: {
  visible: boolean;
  username: string;
  kind?: 'post' | 'reel' | 'story';
  onClose: () => void;
  onDelete: (reason: string) => Promise<boolean>;
}) {
  const theme = useTheme();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (visible) { setReason(''); setFailed(false); }
  }, [visible, username, kind]);
  const submit = async () => {
    const trimmed = reason.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      if (await onDelete(trimmed)) onClose();
      else setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => { if (!busy) onClose(); }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[styles.backdrop, { backgroundColor: theme.scrim }]}>
        <View style={[styles.dialog, { backgroundColor: theme.elevated, borderColor: theme.border }]}>
          <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>Delete {kind}?</Text>
          <Text style={[styles.description, { color: theme.textMuted }]}>@{username} will be notified why their {kind} was removed.</Text>
          <TextInput
            accessibilityLabel="Reason for removal"
            placeholder="Reason for removal"
            placeholderTextColor={theme.textMuted}
            value={reason}
            onChangeText={setReason}
            editable={!busy}
            multiline
            maxLength={500}
            style={[styles.input, { color: theme.text, borderColor: theme.border }]}
          />
          {failed ? <Text accessibilityRole="alert" style={{ color: theme.danger }}>Could not delete. Please try again.</Text> : null}
          <View style={styles.actions}>
            <Pressable accessibilityRole="button" disabled={busy} onPress={onClose} style={styles.button}>
              <Text style={{ color: theme.text }}>Cancel</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`Delete ${kind}`} disabled={busy || !reason.trim()} onPress={() => void submit()} style={styles.button}>
              {busy ? <ActivityIndicator color={theme.danger} /> : <Text style={{ color: reason.trim() ? theme.danger : theme.textMuted, fontWeight: '700' }}>Delete</Text>}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'center', padding: 20 },
  dialog: { width: '100%', maxWidth: 440, alignSelf: 'center', borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: 18, gap: 12 },
  title: { fontSize: 18, fontWeight: '700' },
  description: { fontSize: 14 },
  input: { minHeight: 96, borderWidth: 1, borderRadius: 8, padding: 12, textAlignVertical: 'top' },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  button: { minWidth: 72, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
});
