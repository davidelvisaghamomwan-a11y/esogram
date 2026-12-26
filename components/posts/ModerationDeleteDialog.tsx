import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useTheme } from '@/lib/theme';
import {
  canSubmitModerationReason,
  MODERATION_REASONS,
  OTHER_MODERATION_REASON,
  reasonRequiresNote,
  type ModeratedContentKind,
} from '@/lib/moderationReasons';

/** A staff removal needs a preset reason the author can read in Activity. */
export function ModerationDeleteDialog({ visible, username, kind = 'post', onClose, onDelete }: {
  visible: boolean;
  username: string;
  kind?: ModeratedContentKind;
  onClose: () => void;
  onDelete: (reason: string, note?: string) => Promise<boolean>;
}) {
  const theme = useTheme();
  const [reason, setReason] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (visible) { setReason(null); setNote(''); setFailed(false); }
  }, [visible, username, kind]);

  const needsNote = reasonRequiresNote(reason);
  const canDelete = canSubmitModerationReason(reason, note);

  const submit = async () => {
    if (!reason || !canDelete || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      if (await onDelete(reason, note.trim() || undefined)) onClose();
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

          <ScrollView style={styles.reasons} contentContainerStyle={styles.reasonsContent} keyboardShouldPersistTaps="handled">
            {MODERATION_REASONS.map((option) => {
              const selected = reason === option;
              return (
                <Pressable
                  key={option}
                  accessibilityRole="radio"
                  accessibilityLabel={option}
                  accessibilityState={{ selected, checked: selected }}
                  disabled={busy}
                  onPress={() => setReason(option)}
                  style={styles.reasonRow}>
                  <View style={[styles.radio, { borderColor: selected ? theme.accent : theme.border }]}>
                    {selected ? <Ionicons name="checkmark-circle" size={20} color={theme.accent} /> : null}
                  </View>
                  <Text style={[styles.reasonLabel, { color: theme.text }]}>{option}</Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <TextInput
            accessibilityLabel="Add note (optional)"
            placeholder={needsNote ? 'Add note (required for Other)' : 'Add note (optional)'}
            placeholderTextColor={theme.textMuted}
            value={note}
            onChangeText={setNote}
            editable={!busy}
            multiline
            maxLength={500}
            style={[styles.input, { color: theme.text, borderColor: theme.border }]}
          />
          {needsNote && !note.trim() ? (
            <Text style={[styles.hint, { color: theme.textMuted }]}>Add a note because you chose {OTHER_MODERATION_REASON}.</Text>
          ) : null}
          {failed ? <Text accessibilityRole="alert" style={{ color: theme.danger }}>Could not delete. Please try again.</Text> : null}
          <View style={styles.actions}>
            <Pressable accessibilityRole="button" disabled={busy} onPress={onClose} style={styles.button}>
              <Text style={{ color: theme.text }}>Cancel</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`Delete ${kind}`} disabled={busy || !canDelete} onPress={() => void submit()} style={styles.button}>
              {busy ? <ActivityIndicator color={theme.danger} /> : <Text style={{ color: canDelete ? theme.danger : theme.textMuted, fontWeight: '700' }}>Delete</Text>}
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
  reasons: { maxHeight: 240 },
  reasonsContent: { paddingVertical: 2 },
  reasonRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingVertical: 6 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  reasonLabel: { flex: 1, fontSize: 14 },
  input: { minHeight: 76, borderWidth: 1, borderRadius: 8, padding: 12, textAlignVertical: 'top' },
  hint: { fontSize: 12 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  button: { minWidth: 72, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
});
