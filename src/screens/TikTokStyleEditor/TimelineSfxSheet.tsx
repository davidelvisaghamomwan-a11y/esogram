import { Audio } from 'expo-av';
import { useCallback, useEffect, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { createSoundPreviewSource } from '@/lib/media/mixTimelineSoundEffects';
import { MAX_SOUND_CUES, renderSoundEffects, TIMELINE_SOUND_EFFECTS, type TimelineSoundCue, type TimelineSoundId } from '@/lib/media/timelineSoundEffects';
import { CustomSlider } from '@/components/create/editor/CustomSlider';
import { EditorWhiteSheet } from './editorSheets';

type Props = {
  close: () => void;
  durationMs: number;
  selected: string | null;
  select: (id: string | null) => void;
  update: (id: string, patch: Partial<Pick<TimelineSoundCue, 'startMs' | 'durationMs' | 'gain'>>) => void;
  onSliding: (active: boolean) => void;
  cues: TimelineSoundCue[];
  addCue: (id: TimelineSoundId) => void;
  removeCue: (id: string) => void;
};

const soundIds = Object.keys(TIMELINE_SOUND_EFFECTS) as TimelineSoundId[];

export function TimelineSfxSheet({ close, durationMs, selected, select, update, onSliding, cues, addCue, removeCue }: Props) {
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

  const editing = cues.find((cue) => cue.id === selected);
  const effectDuration = editing ? TIMELINE_SOUND_EFFECTS[editing.soundId].durationMs : 0;
  const length = editing?.durationMs ?? effectDuration;
  return (
    <EditorWhiteSheet title="Sound effects" close={() => { stop(); close(); }} shareLayout>
      <Text style={styles.note}>Add a sound at the playhead.</Text>
      {soundIds.map((id) => {
        const title = TIMELINE_SOUND_EFFECTS[id].title;
        return <View key={id} style={styles.row}>
          <Text style={styles.name}>{title}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={`Preview ${title}`} onPress={() => preview(id)} style={styles.button}><Text style={styles.label}>Preview</Text></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={`Add ${title}`} disabled={durationMs <= 0 || cues.length >= MAX_SOUND_CUES}
            onPress={() => { stop(); addCue(id); }} style={[styles.button, (durationMs <= 0 || cues.length >= MAX_SOUND_CUES) && styles.disabled]}><Text style={styles.label}>Add</Text></Pressable>
        </View>;
      })}
      {cues.map((cue) => <Pressable key={cue.id} accessibilityRole="button" accessibilityState={{ selected: selected === cue.id }}
        onPress={() => select(cue.id)} style={styles.button}>
        <Text style={styles.label}>{TIMELINE_SOUND_EFFECTS[cue.soundId].title} · {(cue.startMs / 1000).toFixed(2)} s</Text>
      </Pressable>)}
      {editing ? <View>
        <Text style={styles.heading}>{TIMELINE_SOUND_EFFECTS[editing.soundId].title}</Text>
        <Text style={styles.note}>Start · {(editing.startMs / 1000).toFixed(2)} s</Text>
        <CustomSlider label="SFX start" value={editing.startMs} min={0} max={Math.max(1, durationMs - length)} step={10}
          onInteractionChange={onSliding} onChangeEnd={(startMs) => update(editing.id, { startMs })} />
        <Text style={styles.note}>Trim · {(length / 1000).toFixed(2)} s</Text>
        <CustomSlider label="SFX duration" value={length} min={1} max={Math.max(1, Math.min(effectDuration, durationMs - editing.startMs))} step={5}
          onInteractionChange={onSliding} onChangeEnd={(value) => update(editing.id, { durationMs: value })} />
        <Text style={styles.note}>Volume · {Math.round(editing.gain * 100)}%</Text>
        <CustomSlider label="SFX volume" value={editing.gain * 100} min={0} max={100}
          onInteractionChange={onSliding} onChangeEnd={(volume) => update(editing.id, { gain: volume / 100 })} />
        <Pressable accessibilityRole="button" accessibilityLabel="Delete sound effect" style={styles.button}
          onPress={() => { removeCue(editing.id); select(null); }}><Text style={styles.label}>Delete</Text></Pressable>
      </View> : null}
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
