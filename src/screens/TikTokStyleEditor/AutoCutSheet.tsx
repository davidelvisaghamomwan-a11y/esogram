import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { TOUCH_TARGET } from '@/lib/layout';
import { editorChromeColors as chrome } from '@/lib/theme';
import { AUTOCUT_PRESETS, buildAutoCutPlan, formatAutoCutDuration, type AutoCutPresetId } from '@/lib/media/autoCut';

const cards = [...AUTOCUT_PRESETS].sort((a, b) => Number(b.id === 'original') - Number(a.id === 'original'));

type Props = {
  sourceDurationMs: number;
  selected: AutoCutPresetId;
  titleFor: (id: AutoCutPresetId) => string;
  labels: { title: string; hint: string; done: string; reset: string; apply: string };
  bottomInset: number;
  busy: boolean;
  canReset: boolean;
  onSelect: (id: AutoCutPresetId) => void;
  onClose: () => void;
  onApply: () => void;
  onReset: () => void;
};

export function AutoCutSheet({
  sourceDurationMs, selected, titleFor, labels, bottomInset, busy, canReset, onSelect, onClose, onApply, onReset,
}: Props) {
  return (
    <View style={styles.overlay} accessibilityViewIsModal>
      <Pressable style={styles.scrim} onPress={onClose} accessible={false} focusable={false} />
      <View style={[styles.sheet, { paddingBottom: Math.max(12, bottomInset) }]}>
        <View style={styles.header}>
          <Text accessibilityRole="header" style={styles.title}>{labels.title}</Text>
          <Pressable accessibilityRole="button" onPress={onClose} style={styles.done}>
            <Text style={styles.actionText}>{labels.done}</Text>
          </Pressable>
        </View>
        <ScrollView bounces={false} style={styles.scroller} contentContainerStyle={styles.content}>
          <Text style={styles.hint}>{labels.hint}</Text>
          <View style={styles.cards}>
            {cards.map((preset) => {
              const active = preset.id === selected;
              const plan = buildAutoCutPlan(preset.id, sourceDurationMs);
              const duration = preset.id === 'original' ? sourceDurationMs
                : Math.min(sourceDurationMs, plan.maxDurationMs) / (plan.segments[0]?.playbackRate ?? 1);
              return (
                <Pressable key={preset.id} accessibilityRole="button" accessibilityLabel={`AutoCut ${titleFor(preset.id)}`}
                  accessibilityState={{ selected: active, disabled: busy }} disabled={busy} onPress={() => onSelect(preset.id)}
                  style={[styles.card, { backgroundColor: `${preset.accent}24` }, active && styles.cardActive]}>
                  <Text style={styles.cardTitle}>{titleFor(preset.id)}</Text>
                  <Text style={styles.hint}>{formatAutoCutDuration(duration)}</Text>
                </Pressable>
              );
            })}
          </View>
          <View style={styles.actions}>
            <Pressable accessibilityRole="button" disabled={busy || !canReset} onPress={onReset}
              style={[styles.action, styles.reset, (busy || !canReset) && styles.disabled]}>
              <Text style={styles.actionText}>{labels.reset}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" disabled={busy} onPress={onApply}
              style={[styles.action, styles.apply, busy && styles.disabled]}>
              <Text style={styles.actionText}>{labels.apply}</Text>
            </Pressable>
          </View>
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, zIndex: 19, justifyContent: 'flex-end' },
  scrim: { ...StyleSheet.absoluteFillObject, backgroundColor: chrome.iconShadow },
  sheet: { maxHeight: '74%', backgroundColor: chrome.dock, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: 16 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 6, gap: 8 },
  title: { color: chrome.text, fontSize: 22, fontWeight: '700', flexShrink: 1 },
  done: { minHeight: TOUCH_TARGET, minWidth: TOUCH_TARGET, alignItems: 'flex-end', justifyContent: 'center' },
  scroller: { flexGrow: 0, flexShrink: 1 },
  content: { gap: 12, paddingBottom: 8 },
  hint: { color: chrome.muted, fontSize: 13, lineHeight: 18 },
  cards: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 8 },
  card: { width: '49%', minHeight: TOUCH_TARGET, justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 8, gap: 3, borderRadius: 10, borderWidth: 1, borderColor: chrome.hairline },
  cardActive: { borderColor: chrome.primary },
  cardTitle: { color: chrome.text, fontSize: 14, fontWeight: '700' },
  actions: { flexDirection: 'row', alignItems: 'stretch', gap: 8 },
  action: { flex: 1, minHeight: TOUCH_TARGET, padding: 8, justifyContent: 'center', alignItems: 'center', borderRadius: 24 },
  reset: { backgroundColor: chrome.control },
  apply: { backgroundColor: chrome.primary },
  actionText: { fontSize: 14, color: chrome.text, fontWeight: '700', textAlign: 'center' },
  disabled: { opacity: 0.55 },
});
