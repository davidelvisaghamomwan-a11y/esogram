/**
 * Reply bar at the bottom of a story. Typing pauses the story (onFocus/onBlur).
 * Sending clears the box. Empty or spaces-only text is never sent.
 */
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

const TOUCH_TARGET = 48;

export type StoryReplyBarProps = {
  placeholder: string;
  onSend: (text: string) => void;
  onFocusChange?: (focused: boolean) => void;
  bottomInset?: number;
};

export function StoryReplyBar({ placeholder, onSend, onFocusChange, bottomInset = 0 }: StoryReplyBarProps) {
  const [draft, setDraft] = useState('');
  const send = () => {
    const text = draft.trim();
    if (!text) return;
    onSend(text);
    setDraft('');
  };
  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[styles.wrap, { paddingBottom: bottomInset + 8 }]}
    >
      <View style={styles.field}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          onFocus={() => onFocusChange?.(true)}
          onBlur={() => onFocusChange?.(false)}
          placeholder={placeholder}
          placeholderTextColor="#D1D5DB"
          style={styles.input}
          returnKeyType="send"
          onSubmitEditing={send}
        />
      </View>
      {draft.trim() ? (
        <Pressable onPress={send} style={styles.send} accessibilityRole="button" accessibilityLabel="Send reply">
          <Text style={styles.sendText}>Send</Text>
        </Pressable>
      ) : null}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 0,
    zIndex: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  field: {
    flex: 1,
  },
  input: {
    minHeight: TOUCH_TARGET,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.6)',
    paddingHorizontal: 16,
    color: '#FFFFFF',
    fontSize: 15,
  },
  send: {
    minHeight: TOUCH_TARGET,
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  sendText: {
    color: '#60A5FA',
    fontWeight: '700',
    fontSize: 15,
  },
});
