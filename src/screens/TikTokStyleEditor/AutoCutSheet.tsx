import { Image } from 'expo-image';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { TOUCH_TARGET } from '@/lib/layout';
import { editorChromeColors as chrome } from '@/lib/theme';
import { AUTOCUT_PRESETS, buildAutoCutPlan, formatAutoCutDuration, type AutoCutPresetId } from '@/lib/media/autoCut';

const cards = [...AUTOCUT_PRESETS].sort((a, b) => Number(b.id === 'original') - Number(a.id === 'original'));

type Props = {
  sourceDurationMs: number;
  sourceThumbnail?: string;
  selected: AutoCutPresetId;
  titleFor: (id: AutoCutPresetId) => string;
  labels: { title: string; hint: string; done: string; reset: string; apply: string };
  bottomInset: number;
  busy: boolean;
  error?: string | null;
  canReset: boolean;
  beatReady?: boolean;
  beatDurationMs?: number;
  analyzing?: boolean;
  canApply?: boolean;
  onSelect: (id: AutoCutPresetId) => void;
  onClose: () => void;
  onApply: () => void;
  onReset: () => void;
  onReplayBeat?: () => void;
};

export function AutoCutSheet({
  sourceDurationMs, sourceThumbnail, selected, titleFor, labels, bottomInset, busy, error, canReset, beatReady, beatDurationMs, analyzing, canApply = true, onSelect, onClose, onApply, onReset, onReplayBeat,
}: Props) {
  const { width } = useWindowDimensions();
  const cardWidth = Math.max(64, Math.min(92, width * 0.2));
  return (
    <View pointerEvents="box-none" style={styles.overlay}>
      <View style={[styles.sheet, { paddingBottom: Math.max(12, bottomInset) }]}>
        <View style={styles.header}>
          <Text accessibilityRole="header" style={styles.title}>{labels.title}</Text>
          <Pressable accessibilityRole="button" onPress={onClose} style={styles.done}>
            <Text style={styles.actionText}>{labels.done}</Text>
          </Pressable>
        </View>
        <Text style={styles.hint}>{labels.hint}</Text>
        {analyzing ? <Text style={styles.hint}>Analyzing sound…</Text> : null}
        {beatReady ? <View style={styles.previewRow}>
          <Text style={[styles.hint, styles.previewHint]}>Preview cuts and sound. Other edits appear after Apply.</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Replay beat sync preview" onPress={onReplayBeat} disabled={busy} style={styles.done}>
            <Text style={styles.actionText}>Replay</Text>
          </Pressable>
        </View> : null}
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        <ScrollView horizontal bounces={false} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.cards}>
            {cards.map((preset) => {
              const active = preset.id === selected;
              const plan = buildAutoCutPlan(preset.id, sourceDurationMs);
              const duration = preset.id === 'beat_15s' ? beatDurationMs
                : preset.id === 'original' ? sourceDurationMs
                : Math.min(sourceDurationMs, plan.maxDurationMs) / (plan.segments[0]?.playbackRate ?? 1);
              return (
                <Pressable key={preset.id} accessibilityRole="button" accessibilityLabel={`AutoCut ${titleFor(preset.id)}`}
                  accessibilityState={{ selected: active, disabled: busy }} disabled={busy} onPress={() => onSelect(preset.id)}
                  style={[styles.card, { width: cardWidth }]}>
                  <View style={[styles.thumbnail, { width: cardWidth }, active && styles.cardActive]}>
                    {sourceThumbnail ? <Image source={{ uri: sourceThumbnail }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
                    {duration != null ? <View style={styles.durationPill}><Text style={styles.duration}>{formatAutoCutDuration(duration)}</Text></View> : null}
                  </View>
                  <Text numberOfLines={1} style={styles.cardTitle}>{titleFor(preset.id)}</Text>
                </Pressable>
              );
            })}
        </ScrollView>
        <View style={styles.actions}>
            <Pressable accessibilityRole="button" disabled={busy || !canReset} onPress={onReset}
              style={[styles.action, styles.reset, (busy || !canReset) && styles.disabled]}>
              <Text style={styles.actionText}>{labels.reset}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" disabled={busy || !canApply} onPress={onApply}
              style={[styles.action, styles.apply, (busy || !canApply) && styles.disabled]}>
              <Text style={styles.actionText}>{labels.apply}</Text>
            </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, zIndex: 19, justifyContent: 'flex-end' },
  sheet: { backgroundColor: chrome.sheet, paddingHorizontal: 16, gap: 6 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 6, gap: 8 },
  title: { color: chrome.text, fontSize: 22, fontWeight: '700', flexShrink: 1 },
  done: { minHeight: TOUCH_TARGET, minWidth: TOUCH_TARGET, alignItems: 'flex-end', justifyContent: 'center' },
  hint: { color: chrome.muted, fontSize: 13, lineHeight: 18 },
  previewRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  previewHint: { flex: 1 },
  error: { color: chrome.primary, fontSize: 13 },
  cards: { flexDirection: 'row', gap: 10, paddingVertical: 4 },
  card: { minHeight: TOUCH_TARGET, gap: 4 },
  thumbnail: { aspectRatio: 0.8, overflow: 'hidden', backgroundColor: chrome.control, borderRadius: 8, borderWidth: 2, borderColor: chrome.hairline, justifyContent: 'flex-end', alignItems: 'flex-end' },
  cardActive: { borderColor: chrome.text },
  durationPill: { backgroundColor: chrome.iconShadow, paddingHorizontal: 3, borderRadius: 3 },
  duration: { color: chrome.text, fontSize: 11 },
  cardTitle: { color: chrome.text, fontSize: 12, fontWeight: '700', textAlign: 'center' },
  actions: { flexDirection: 'row', alignItems: 'stretch', gap: 8 },
  action: { flex: 1, minHeight: TOUCH_TARGET, padding: 8, justifyContent: 'center', alignItems: 'center', borderRadius: 24 },
  reset: { backgroundColor: chrome.control },
  apply: { backgroundColor: chrome.primary },
  actionText: { fontSize: 14, color: chrome.text, fontWeight: '700', textAlign: 'center' },
  disabled: { opacity: 0.55 },
});
