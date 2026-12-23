import { Audio } from 'expo-av';
import { useCallback, useEffect, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { createSoundPreviewSource } from '@/lib/media/mixTimelineSoundEffects';
import { MAX_SOUND_CUES, renderSoundEffects, TIMELINE_SOUND_EFFECTS, type TimelineSoundCue, type TimelineSoundId } from '@/lib/media/timelineSoundEffects';
import { EditorWhiteSheet } from './editorSheets';

type Props = {
  close: () => void;
  openMusic: () => void;
  openVoiceover: () => void;
  hasVoiceover: boolean;
  canExport: boolean;
  cues: TimelineSoundCue[];
  addCue: (id: TimelineSoundId) => void;
  removeCue: (id: string) => void;
};

const soundIds = Object.keys(TIMELINE_SOUND_EFFECTS) as TimelineSoundId[];

export function TimelineSoundSheet({ close, openMusic, openVoiceover, hasVoiceover, canExport, cues, addCue, removeCue }: Props) {
  const generation = useRef(0);
  const player = useRef<{ sound?: Audio.Sound; release: () => void } | null>(null);
  const stop = useCallback(() => {
    generation.current += 1;
    const current = player.current;
    player.current = null;
    if (current?.sound) void current.sound.unloadAsync().catch(() => {}).finally(current.release);
    else current?.release();
  }, []);
  useEffect(() => stop, [stop]);

  const preview = (soundId: TimelineSoundId) => {
    stop();
    const token = generation.current;
    const track = renderSoundEffects([{ id: 'preview', soundId, startMs: 0, gain: 0.7 }], 1000);
    if (!track) return;
    try {
      const source = createSoundPreviewSource(track.bytes);
      const request: NonNullable<typeof player.current> = { release: source.release };
      player.current = request;
      void Audio.Sound.createAsync({ uri: source.uri }, { shouldPlay: false }).then(({ sound }) => {
        if (generation.current !== token) {
          void sound.unloadAsync().catch(() => {}).finally(source.release);
          return;
        }
        request.sound = sound;
        sound.setOnPlaybackStatusUpdate((status) => {
          if (generation.current === token && status.isLoaded && status.didJustFinish) stop();
        });
        void sound.playAsync().catch(() => { if (generation.current === token) stop(); });
      }).catch(() => { if (generation.current === token) stop(); });
    } catch { /* An unavailable preview must not prevent adding or removing a cue. */ }
  };

  return (
    <EditorWhiteSheet title="Timeline sound" close={close} shareLayout>
      <View style={styles.row}>
        <Pressable accessibilityRole="button" onPress={openMusic} style={styles.button}><Text style={styles.label}>Music and volume</Text></Pressable>
        <Pressable accessibilityRole="button" disabled={!canExport} onPress={openVoiceover} style={[styles.button, !canExport && styles.disabled]}>
          <Text style={styles.label}>{hasVoiceover ? 'Edit voiceover' : 'Record voiceover'}</Text>
        </Pressable>
      </View>
      <Text style={styles.heading}>Sound effects</Text>
      <Text style={styles.note}>{canExport ? 'Add a sound at the playhead.' : 'You can preview sounds here. Add them in the Esogram mobile app.'}</Text>
      {soundIds.map((id) => {
        const title = TIMELINE_SOUND_EFFECTS[id].title;
        return <View key={id} style={styles.row}>
          <Text style={styles.name}>{title}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={`Preview ${title}`} onPress={() => preview(id)} style={styles.button}><Text style={styles.label}>Preview</Text></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={`Add ${title}`} disabled={!canExport || cues.length >= MAX_SOUND_CUES}
            onPress={() => addCue(id)} style={[styles.button, (!canExport || cues.length >= MAX_SOUND_CUES) && styles.disabled]}><Text style={styles.label}>Add</Text></Pressable>
        </View>;
      })}
      {cues.map((cue) => <View key={cue.id} style={styles.row}>
        <Text style={styles.name}>{TIMELINE_SOUND_EFFECTS[cue.soundId].title} · {(cue.startMs / 1000).toFixed(1)} s</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${TIMELINE_SOUND_EFFECTS[cue.soundId].title} at ${(cue.startMs / 1000).toFixed(1)} seconds`}
          onPress={() => removeCue(cue.id)} style={styles.button}><Text style={styles.label}>Remove</Text></Pressable>
      </View>)}
    </EditorWhiteSheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  button: { backgroundColor: '#F2F2F2', minHeight: 48, paddingHorizontal: 12, justifyContent: 'center', borderRadius: 9 },
  label: { color: '#171717', fontWeight: '600' },
  name: { color: '#171717', flex: 1 },
  heading: { color: '#171717', fontWeight: '700', fontSize: 16, marginTop: 6 },
  note: { color: '#555555' },
  disabled: { opacity: 0.52 },
});
