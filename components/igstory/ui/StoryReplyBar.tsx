/**
 * "Send message" box at the bottom of someone else's story, as in Instagram:
 * an outlined pill that takes the free width. The Send word appears only when
 * there is text. Typing pauses the story (onFocusChange). Empty text is never sent.
 * The heart and paper plane sit beside it in the viewer, not here.
 */
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

const TOUCH_TARGET = 48;

export type StoryReplyBarProps = {
  placeholder: string;
  /** Returns false (or resolves false) when the reply did not send. */
  onSend: (text: string) => void | boolean | Promise<void | boolean>;
  onFocusChange?: (focused: boolean) => void;
};

export function StoryReplyBar({ placeholder, onSend, onFocusChange }: StoryReplyBarProps) {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const send = async () => {
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      const result = await onSend(text);
      if (result !== false) setDraft('');
    } finally {
      setSending(false);
    }
  };
  return (
    <View style={styles.wrap}>
      <TextInput
        value={draft}
        onChangeText={setDraft}
        onFocus={() => onFocusChange?.(true)}
        onBlur={() => onFocusChange?.(false)}
        placeholder={placeholder}
        placeholderTextColor="rgba(255,255,255,0.85)"
        style={styles.input}
        returnKeyType="send"
        onSubmitEditing={() => void send()}
        editable={!sending}
      />
      {draft.trim() ? (
        <Pressable
          onPress={() => void send()}
          disabled={sending}
          style={styles.send}
          accessibilityRole="button"
          accessibilityLabel="Send reply"
        >
          <Text style={styles.sendText}>{sending ? 'Sending' : 'Send'}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  input: {
    flex: 1,
    minHeight: TOUCH_TARGET,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.75)',
    paddingHorizontal: 18,
    color: '#FFFFFF',
    fontSize: 15,
  },
  send: {
    minHeight: TOUCH_TARGET,
    justifyContent: 'center',
    paddingLeft: 10,
  },
  sendText: {
    color: '#60A5FA',
    fontWeight: '700',
    fontSize: 15,
  },
});
