import { useMemo, useRef, useState } from 'react';
import { TextInput, type NativeSyntheticEvent, type TextInputSelectionChangeEventData } from 'react-native';
import { activeCaptionToken, insertCaptionToken } from '@/utils/activeCaptionToken';

export function useCaptionTokens(value: string, onChange: (value: string) => void, accept?: (value: string) => boolean) {
  const inputRef = useRef<TextInput>(null);
  const [selection, setSelection] = useState({ start: value.length, end: value.length });
  const token = useMemo(() => selection.start === selection.end ? activeCaptionToken(value, selection.start) : null, [value, selection]);
  const onChangeText = (next: string) => {
    if (accept && !accept(next)) return;
    const cursor = Math.max(0, Math.min(next.length, selection.start + next.length - value.length));
    setSelection({ start: cursor, end: cursor });
    onChange(next);
  };
  const onSelectionChange = (event: NativeSyntheticEvent<TextInputSelectionChangeEventData>) => setSelection(event.nativeEvent.selection);
  const insert = (name: string) => {
    if (!token) return;
    const next = insertCaptionToken(value, token, name);
    if (accept && !accept(next.text)) return;
    setSelection({ start: next.cursor, end: next.cursor });
    onChange(next.text);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.setNativeProps({ selection: { start: next.cursor, end: next.cursor } });
    });
  };
  return { inputRef, token, onChangeText, onSelectionChange, insert };
}
