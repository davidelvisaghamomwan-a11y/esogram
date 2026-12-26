import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { speakText, stopSpeaking, supportsTextToSpeech } from '@esogram/audio-mixer';

const RATES = [0.75, 1, 1.25] as const;

/** Dark bottom sheet that reads the current text aloud for preview. */
export function TextToSpeechSheet({ text, onClose }: { text: string; onClose: () => void }) {
  const { bottom } = useSafeAreaInsets();
  const [rate, setRate] = useState(1);
  const [speaking, setSpeaking] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const available = supportsTextToSpeech();
  const spoken = text.trim();
  const canPlay = available && spoken.length > 0;

  const clearTimer = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  const stop = () => {
    stopSpeaking();
    clearTimer();
    setSpeaking(false);
  };
  useEffect(() => () => { stopSpeaking(); if (timer.current) clearTimeout(timer.current); }, []);

  const togglePlayback = async () => {
    if (speaking) {
      stop();
      return;
    }
    if (!canPlay) return;
    try {
      await speakText(spoken, rate);
      setSpeaking(true);
      clearTimer();
      const estimate = Math.min(15000, Math.max(1400, (spoken.length * 75) / rate));
      timer.current = setTimeout(() => { setSpeaking(false); timer.current = null; }, estimate);
    } catch {
      setSpeaking(false);
    }
  };
  const changeRate = (next: number) => {
    if (speaking) stop();
    setRate(next);
  };

  return (
    <View style={styles.backdrop} pointerEvents="box-none">
      <Pressable style={styles.dismiss} accessibilityRole="button" accessibilityLabel="Close text to speech" onPress={onClose} />
      <View style={[styles.sheet, { paddingBottom: Math.max(bottom, 12) + 12 }]}>
        <View pointerEvents="none" style={styles.handle} />
        <View style={styles.header}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close text to speech" onPress={onClose} style={styles.iconButton}>
            <Ionicons name="chevron-down" size={22} color="#FFFFFF" />
          </Pressable>
          <View style={styles.heading}>
            <Text accessibilityRole="header" style={styles.title}>Text to speech</Text>
            <Text style={styles.subtitle}>Hear how your text sounds</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Done with text to speech" onPress={onClose} style={styles.doneButton}>
            <Text style={styles.doneText}>Done</Text>
          </Pressable>
        </View>

        <View style={styles.previewCard}>
          <Text numberOfLines={3} style={styles.previewText}>
            {spoken || 'Add text to read it aloud'}
          </Text>
          <View style={styles.waveRow} pointerEvents="none">
            {[10, 20, 30, 16, 26, 12, 22, 32, 18, 26, 14, 24, 12, 20, 10].map((bar, index) => (
              <View key={index} style={[styles.waveBar, { height: speaking ? bar : 6, opacity: speaking ? 1 : 0.4 }]} />
            ))}
          </View>
        </View>

        <View style={styles.rateRow}>
          <Text style={styles.rateLabel}>Speed</Text>
          <View style={styles.ratePills}>
            {RATES.map((value) => {
              const selected = rate === value;
              return (
                <Pressable key={value} accessibilityRole="button" accessibilityLabel={`Speech speed ${value} times`}
                  accessibilityState={{ selected }} onPress={() => changeRate(value)}
                  style={[styles.ratePill, selected && styles.ratePillActive]}>
                  <Text style={[styles.ratePillText, selected && styles.ratePillTextActive]}>{value}x</Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <Pressable accessibilityRole="button" accessibilityLabel={speaking ? 'Stop reading text' : 'Read text aloud'}
          accessibilityState={{ disabled: !canPlay && !speaking }} disabled={!canPlay && !speaking} onPress={() => void togglePlayback()}
          style={[styles.playButton, (!canPlay && !speaking) && styles.disabled, speaking && styles.playButtonActive]}>
          <Ionicons name={speaking ? 'stop' : 'volume-high'} size={24} color={speaking ? '#FFFFFF' : '#111111'} />
          <Text style={[styles.playText, speaking && styles.playTextActive]}>{speaking ? 'Stop' : 'Read aloud'}</Text>
        </Pressable>

        <Text style={styles.note}>
          {!available
            ? 'Text to speech needs an updated debug Android build.'
            : !spoken
              ? 'Type some text first, then tap Read aloud.'
              : 'Plays aloud for preview. The exported video keeps its original audio.'}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFillObject, zIndex: 16, justifyContent: 'flex-end' },
  dismiss: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.46)' },
  sheet: {
    backgroundColor: 'rgba(16,16,17,0.97)', borderTopLeftRadius: 26, borderTopRightRadius: 26,
    paddingTop: 8, paddingHorizontal: 16, borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.12)', gap: 14,
  },
  handle: { alignSelf: 'center', width: 38, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.32)' },
  header: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: -4 },
  iconButton: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' },
  heading: { flex: 1, gap: 1 },
  title: { color: '#FFFFFF', fontSize: 17, fontWeight: '700' },
  subtitle: { color: 'rgba(255,255,255,0.62)', fontSize: 12 },
  doneButton: { minHeight: 40, minWidth: 54, paddingHorizontal: 10, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' },
  doneText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  previewCard: { backgroundColor: 'rgba(255,255,255,0.07)', borderRadius: 18, paddingHorizontal: 18, paddingVertical: 18, alignItems: 'center', gap: 16 },
  previewText: { color: '#FFFFFF', fontSize: 20, lineHeight: 28, fontWeight: '600', textAlign: 'center' },
  waveRow: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 34 },
  waveBar: { width: 3, borderRadius: 2, backgroundColor: '#FE2C55' },
  rateRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rateLabel: { color: 'rgba(255,255,255,0.78)', fontSize: 14, fontWeight: '600' },
  ratePills: { flexDirection: 'row', gap: 8 },
  ratePill: { minWidth: 58, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  ratePillActive: { backgroundColor: '#FFFFFF' },
  ratePillText: { color: 'rgba(255,255,255,0.82)', fontSize: 13, fontWeight: '700' },
  ratePillTextActive: { color: '#111111' },
  playButton: { minHeight: 54, borderRadius: 27, backgroundColor: '#FFFFFF', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  playButtonActive: { backgroundColor: '#FE2C55' },
  playText: { color: '#111111', fontSize: 16, fontWeight: '800' },
  playTextActive: { color: '#FFFFFF' },
  note: { color: 'rgba(255,255,255,0.58)', fontSize: 12, lineHeight: 18, textAlign: 'center' },
  disabled: { opacity: 0.42 },
});
