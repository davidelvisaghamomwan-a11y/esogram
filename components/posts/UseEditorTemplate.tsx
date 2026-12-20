import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { fetchAudioInfo } from '@/lib/audioPage';
import { openCreateWithAudio } from '@/src/navigation/createFlow';
import { fetchEditorTemplates } from '@/src/screens/TikTokStyleEditor/templateApi';

export function UseEditorTemplate({ postId, audioId, color }: { postId: string; audioId: string; color: string }) {
  const [status, setStatus] = useState<'ready' | 'loading' | 'error'>('ready');
  const pending = useRef(false);
  const open = async () => {
    if (pending.current) return;
    pending.current = true;
    setStatus('loading');
    try {
      const [audio, choices] = await Promise.all([fetchAudioInfo(audioId), fetchEditorTemplates(audioId, postId)]);
      const template = choices.find(({ id }) => id === postId);
      if (!audio || !template || (audio.isOriginal && !audio.streamUrl)) throw new Error('Template unavailable');
      setStatus('ready');
      openCreateWithAudio({
        id: audio.id, title: audio.title, artist: audio.artist, isOriginal: audio.isOriginal,
        streamUrl: audio.streamUrl ?? undefined, template,
      });
    } catch {
      setStatus('error');
    } finally {
      pending.current = false;
    }
  };
  return (
    <View>
      <Pressable accessibilityRole="button" disabled={status === 'loading'} style={styles.action} onPress={() => void open()}>
        <Text style={[styles.label, { color }]}>{status === 'loading' ? 'Opening template…' : 'Use template'}</Text>
      </Pressable>
      {status === 'error' ? <Text accessibilityRole="alert" style={{ color }}>This template is unavailable.</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  action: { alignSelf: 'flex-start', minHeight: 40, paddingHorizontal: 12, justifyContent: 'center' },
  label: { fontWeight: '700', fontSize: 14 },
});
