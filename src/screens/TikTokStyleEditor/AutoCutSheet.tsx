/**
 * TikTok-inspired AutoCut sheet.
 *
 * Layout mirrors TikTok / CapCut AutoCut result browsing:
 * - Title + close
 * - Horizontal carousel of "generated" edit cards (presets)
 * - Segment timeline strip under the selected card
 * - Primary "Use this edit" CTA + Reset
 *
 * Generation is client-side (buildAutoCutPlan). Cards preview the plan
 * structure; live video continues in the main editor behind the sheet.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  StyleSheet,
  Text,
  View,
  type ListRenderItemInfo,
} from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { TOUCH_TARGET } from '@/lib/layout';
import {
  AUTOCUT_PRESETS,
  buildAutoCutPlan,
  formatAutoCutDuration,
  type AutoCutPresetId,
  type AutoCutPresetMeta,
  type AutoCutPlan,
} from '@/lib/media/autoCut';

const CARD_WIDTH = 148;
const CARD_GAP = 12;

type Labels = {
  title: string;
  hint: string;
  apply: string;
  reset: string;
  generating?: string;
  segments?: string;
  done?: string;
};

export type AutoCutSheetProps = {
  visible: boolean;
  sourceDurationMs: number;
  /** Currently applied plan in the editor store (null = none). */
  appliedPlan: AutoCutPlan | null;
  labels: Labels;
  titleFor: (id: AutoCutPresetId) => string;
  busy?: boolean;
  bottomInset?: number;
  onClose: () => void;
  onApply: (preset: AutoCutPresetId) => void;
  onReset: () => void;
};

export function AutoCutSheet({
  visible,
  sourceDurationMs,
  appliedPlan,
  labels,
  titleFor,
  busy = false,
  bottomInset = 0,
  onClose,
  onApply,
  onReset,
}: AutoCutSheetProps) {
  const [selected, setSelected] = useState<AutoCutPresetId>(
    appliedPlan?.presetId ?? 'beat_15s',
  );
  const [generating, setGenerating] = useState(false);
  const genTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!visible) return;
    setSelected(appliedPlan?.presetId ?? 'beat_15s');
  }, [visible, appliedPlan?.presetId]);

  useEffect(
    () => () => {
      if (genTimer.current) clearTimeout(genTimer.current);
    },
    [],
  );

  const plans = useMemo(() => {
    const map = new Map<AutoCutPresetId, AutoCutPlan>();
    for (const preset of AUTOCUT_PRESETS) {
      map.set(preset.id, buildAutoCutPlan(preset.id, sourceDurationMs));
    }
    return map;
  }, [sourceDurationMs]);

  const activePlan = plans.get(selected) ?? plans.get('original')!;
  const activeMeta =
    AUTOCUT_PRESETS.find((p) => p.id === selected) ?? AUTOCUT_PRESETS[0];

  const pickPreset = (id: AutoCutPresetId) => {
    if (id === selected) return;
    setGenerating(true);
    setSelected(id);
    if (genTimer.current) clearTimeout(genTimer.current);
    // Short "compositing" beat so the UI feels like TikTok generating a variant.
    genTimer.current = setTimeout(() => setGenerating(false), 420);
  };

  if (!visible) return null;

  return (
    <View style={[styles.root, { paddingBottom: Math.max(12, bottomInset) }]}>
      <View style={styles.handle} />

      <View style={styles.header}>
        <View style={styles.headerSide}>
          <Ionicons name="sparkles" size={18} color="#FE2C55" />
        </View>
        <Text accessibilityRole="header" style={styles.title}>
          {labels.title}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={labels.done ?? 'Done'}
          onPress={onClose}
          style={styles.headerSide}
        >
          <View style={styles.closeBtn}>
            <Ionicons name="close" size={18} color="#FFFFFF" />
          </View>
        </Pressable>
      </View>

      <Text style={styles.hint}>{labels.hint}</Text>

      {/* Result cards — TikTok AutoCut style carousel */}
      <FlatList
        horizontal
        data={AUTOCUT_PRESETS as AutoCutPresetMeta[]}
        keyExtractor={(item) => item.id}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.carousel}
        ItemSeparatorComponent={() => <View style={{ width: CARD_GAP }} />}
        renderItem={({ item }: ListRenderItemInfo<AutoCutPresetMeta>) => {
          const plan = plans.get(item.id)!;
          const active = item.id === selected;
          const applied = appliedPlan?.presetId === item.id;
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={titleFor(item.id)}
              accessibilityState={{ selected: active }}
              disabled={busy}
              onPress={() => pickPreset(item.id)}
              style={[styles.card, active && styles.cardActive]}
            >
              <View style={[styles.cardMedia, { borderColor: active ? item.accent : 'transparent' }]}>
                <View style={[styles.cardAccent, { backgroundColor: item.accent + '33' }]}>
                  <Ionicons name={item.icon} size={28} color={item.accent} />
                </View>
                <View style={styles.cardBadge}>
                  <Text style={styles.cardBadgeText}>{formatAutoCutDuration(plan.maxDurationMs)}</Text>
                </View>
                {applied ? (
                  <View style={styles.appliedChip}>
                    <Ionicons name="checkmark" size={12} color="#000" />
                    <Text style={styles.appliedChipText}>On</Text>
                  </View>
                ) : null}
              </View>
              <Text numberOfLines={1} style={[styles.cardTitle, active && styles.cardTitleActive]}>
                {titleFor(item.id)}
              </Text>
              <Text numberOfLines={2} style={styles.cardBlurb}>
                {item.blurb}
              </Text>
              <Text style={styles.cardMeta}>
                {plan.segments.length} cut{plan.segments.length === 1 ? '' : 's'}
              </Text>
            </Pressable>
          );
        }}
      />

      {/* Segment timeline for the focused preset */}
      <View style={styles.timelineBlock}>
        <Text style={styles.timelineLabel}>
          {labels.segments ?? 'Cut timeline'} · {titleFor(selected)}
        </Text>
        <View style={styles.timelineTrack}>
          {activePlan.segments.map((seg, index) => {
            const widthPct =
              ((seg.endMs - seg.startMs) / Math.max(1, activePlan.maxDurationMs)) * 100;
            return (
              <View
                key={seg.id}
                style={[
                  styles.timelineSeg,
                  {
                    width: `${Math.max(4, widthPct)}%`,
                    backgroundColor:
                      index % 2 === 0 ? activeMeta.accent : activeMeta.accent + '99',
                    opacity: seg.playbackRate !== 1 ? 0.85 : 1,
                  },
                ]}
              />
            );
          })}
        </View>
        <Text style={styles.timelineHint}>
          {activePlan.segments.length} segments · max{' '}
          {formatAutoCutDuration(activePlan.maxDurationMs)}
          {activePlan.segments.some((s) => s.transition === 'punch_zoom')
            ? ' · punch zoom'
            : activePlan.segments.some((s) => s.transition === 'crossfade')
              ? ' · crossfade'
              : ''}
        </Text>
      </View>

      {generating ? (
        <View style={styles.generatingRow}>
          <ActivityIndicator color="#FE2C55" size="small" />
          <Text style={styles.generatingText}>
            {labels.generating ?? 'Building edit…'}
          </Text>
        </View>
      ) : (
        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={labels.reset}
            disabled={busy || !appliedPlan}
            onPress={onReset}
            style={[styles.secondaryBtn, (!appliedPlan || busy) && styles.btnDisabled]}
          >
            <Text style={styles.secondaryLabel}>{labels.reset}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={labels.apply}
            disabled={busy}
            onPress={() => onApply(selected)}
            style={[styles.primaryBtn, busy && styles.btnDisabled]}
          >
            <Ionicons name="sparkles" size={16} color="#FFFFFF" />
            <Text style={styles.primaryLabel}>{labels.apply}</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    backgroundColor: '#121212',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingTop: 8,
    gap: 10,
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.28)',
    marginBottom: 4,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
  },
  headerSide: {
    width: TOUCH_TARGET,
    height: TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '700',
    flex: 1,
    textAlign: 'center',
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hint: {
    color: 'rgba(255,255,255,0.55)',
    fontSize: 13,
    paddingHorizontal: 16,
    lineHeight: 18,
  },
  carousel: {
    paddingHorizontal: 16,
    paddingVertical: 6,
  },
  card: {
    width: CARD_WIDTH,
    gap: 6,
  },
  cardActive: {
    opacity: 1,
  },
  cardMedia: {
    width: CARD_WIDTH,
    aspectRatio: 9 / 14,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#1C1C1E',
    borderWidth: 2,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cardAccent: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: 'rgba(0,0,0,0.65)',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  cardBadgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
  },
  appliedChip: {
    position: 'absolute',
    left: 8,
    bottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#25F4EE',
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  appliedChipText: {
    color: '#000',
    fontSize: 11,
    fontWeight: '700',
  },
  cardTitle: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 13,
    fontWeight: '600',
  },
  cardTitleActive: {
    color: '#FFFFFF',
  },
  cardBlurb: {
    color: 'rgba(255,255,255,0.45)',
    fontSize: 11,
    lineHeight: 14,
    minHeight: 28,
  },
  cardMeta: {
    color: 'rgba(255,255,255,0.35)',
    fontSize: 11,
  },
  timelineBlock: {
    paddingHorizontal: 16,
    gap: 6,
  },
  timelineLabel: {
    color: 'rgba(255,255,255,0.55)',
    fontSize: 12,
    fontWeight: '600',
  },
  timelineTrack: {
    height: 10,
    borderRadius: 5,
    overflow: 'hidden',
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  timelineSeg: {
    height: '100%',
  },
  timelineHint: {
    color: 'rgba(255,255,255,0.4)',
    fontSize: 11,
  },
  generatingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  generatingText: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 14,
    fontWeight: '600',
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 8,
  },
  secondaryBtn: {
    flex: 1,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryLabel: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
  primaryBtn: {
    flex: 1.4,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#FE2C55',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  primaryLabel: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  btnDisabled: {
    opacity: 0.45,
  },
});

export default AutoCutSheet;
