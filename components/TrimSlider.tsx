/**
 * TrimSlider — the two-handle video trimmer.
 *
 * Used by:
 *   - the Story picker (trim a clip to 60s),
 *   - the Reel picker (15/30/60/90s),
 *   - the Post picker (trim to 60s for the feed),
 *   - the full-screen preview screen.
 *
 * The bar is the clip. The left handle sets the start, the right handle the
 * end; both snap to the nearest second and never cross. The selected window is
 * white, the rest is dark, exactly like Instagram's trimmer.
 */
import { useRef, useState } from 'react';
import { PanResponder, StyleSheet, Text, View } from 'react-native';
import { formatDuration } from '@/lib/mediaPickerData';
import type { PickerTokens } from '@/lib/mediaPickerTheme';

type Props = {
  /** Clip length in seconds. */
  duration: number;
  start: number;
  end: number;
  tokens: Pick<PickerTokens, 'text' | 'muted'>;
  onChange: (start: number, end: number) => void;
  /** Width of the track, measured on layout. */
  height?: number;
  /** Keep a fixed-length window and allow dragging only its start handle. */
  fixedWindow?: number;
};

export function TrimSlider({ duration, start, end, tokens, onChange, height = 48, fixedWindow }: Props) {
  const [trackWidth, setTrackWidth] = useState(0);
  // PanResponder is created once; the values it reads live in refs so a drag
  // is never interrupted by a re-render.
  const widthRef = useRef(0);
  const startRef = useRef(start);
  const endRef = useRef(end);
  const startOriginRef = useRef(start);
  const endOriginRef = useRef(end);
  startRef.current = start;
  endRef.current = end;

  const pxPerSecond = () => (widthRef.current > 0 ? widthRef.current / Math.max(1, duration) : 0);

  const startResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => { startOriginRef.current = startRef.current; },
      onPanResponderMove: (_event, gesture) => {
        const perSecond = pxPerSecond();
        if (!perSecond) return;
        const maxStart = fixedWindow ? duration - fixedWindow : endRef.current - 1;
        const next = Math.max(0, Math.min(startOriginRef.current + gesture.dx / perSecond, maxStart));
        // Snap to whole seconds, the unit the timeline labels show.
        const snapped = Math.round(next);
        onChange(snapped, fixedWindow ? Math.min(duration, snapped + fixedWindow) : endRef.current);
      },
    })
  ).current;

  const endResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !fixedWindow,
      onMoveShouldSetPanResponder: () => !fixedWindow,
      onPanResponderGrant: () => { endOriginRef.current = endRef.current; },
      onPanResponderMove: (_event, gesture) => {
        const perSecond = pxPerSecond();
        if (!perSecond) return;
        const next = Math.min(
          Math.max(1, duration),
          Math.max(startRef.current + 1, endOriginRef.current + gesture.dx / perSecond)
        );
        onChange(startRef.current, Math.round(next));
      },
    })
  ).current;

  const perSecond = trackWidth > 0 ? trackWidth / Math.max(1, duration) : 0;
  const left = Math.max(0, start) * perSecond;
  const right = Math.min(duration, end) * perSecond;

  return (
    <View style={styles.root}>
      <View
        style={[styles.track, { height }]}
        onLayout={(event) => {
          const next = event.nativeEvent.layout.width;
          setTrackWidth(next);
          widthRef.current = next;
        }}>
        {/* Dim everything outside the trim window. */}
        <View style={[styles.dim, { left: 0, width: Math.max(0, left) }]} />
        <View style={[styles.dim, { left: right, right: 0 }]} />

        {/* The kept window. */}
        <View style={[styles.window, { left, width: Math.max(2, right - left) }]} />

        {/* Start handle. */}
        <View style={[styles.handleHit, { left: Math.max(0, left - 16) }]} {...startResponder.panHandlers}>
          <View style={styles.handle}>
            <View style={styles.handleGrip} />
          </View>
        </View>

        {/* End handle is hidden for a fixed audio window. */}
        {!fixedWindow ? (
          <View style={[styles.handleHit, { left: Math.max(0, right - 16) }]} {...endResponder.panHandlers}>
            <View style={styles.handle}>
              <View style={styles.handleGrip} />
            </View>
          </View>
        ) : null}
      </View>

      <View style={styles.labels}>
        <Text style={[styles.label, { color: tokens.text }]}>{formatDuration(start)}</Text>
        <Text style={[styles.hint, { color: tokens.muted }]}>
          {formatDuration(Math.max(0, end - start))} selected
        </Text>
        <Text style={[styles.label, { color: tokens.text }]}>{formatDuration(end)}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 6 },
  track: {
    backgroundColor: '#262626',
    borderRadius: 4,
    overflow: 'hidden',
  },
  dim: { position: 'absolute', top: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.55)' },
  window: { position: 'absolute', top: 0, bottom: 0, backgroundColor: 'rgba(255,255,255,0.18)' },
  handleHit: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  handle: {
    width: 10,
    height: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  handleGrip: { width: 2, height: 16, borderRadius: 1, backgroundColor: '#8E8E8E' },
  labels: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { fontSize: 12, fontWeight: '700' },
  hint: { fontSize: 11 },
});
