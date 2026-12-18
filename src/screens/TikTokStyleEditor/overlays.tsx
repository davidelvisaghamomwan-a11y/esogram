/**
 * Drawing helpers for text and sticker overlays in the TikTok-style editor.
 * Used both in the live preview and in the off-screen layer that is captured
 * for export, so what the user sees is what gets rendered.
 */
import type { ReactNode } from 'react';
import { Platform, StyleSheet, Text, View, type TextStyle } from 'react-native';
import type { StickerOverlay, TextFont, TextOverlay } from '@/src/types/create';

function fontStyle(font: TextFont): TextStyle {
  if (font === 'Classic') {
    return { fontFamily: Platform.select({ ios: 'Georgia', android: 'serif' }), fontWeight: '600' };
  }
  if (font === 'Bold') return { fontWeight: '900' };
  if (font === 'Typewriter') {
    return { fontFamily: Platform.select({ ios: 'Courier', android: 'monospace' }), fontWeight: '700' };
  }
  return { fontWeight: '600' };
}

export function textOverlayStyle(item: TextOverlay): TextStyle {
  return {
    color: item.color,
    fontSize: 22,
    ...fontStyle(item.font),
    ...(item.background
      ? { backgroundColor: 'rgba(0,0,0,0.62)', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, overflow: 'hidden' }
      : { textShadowColor: 'rgba(0,0,0,0.85)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 }),
  };
}

/** Places a node at a share of the frame. x and y are the node's centre, 0 to 1. */
export function OverlayPlacement({ x, y, children }: { x: number; y: number; children: ReactNode }) {
  return (
    <View style={[styles.placement, { left: `${x * 100}%`, top: `${y * 100}%` }]} pointerEvents="none">
      {children}
    </View>
  );
}

export function TextOverlayNode({ item, selected }: { item: TextOverlay; selected?: boolean }) {
  return (
    <Text style={[textOverlayStyle(item), selected ? styles.selected : null]}>{item.text || 'Text'}</Text>
  );
}

export function StickerOverlayNode({ item, selected }: { item: StickerOverlay; selected?: boolean }) {
  return (
    <View style={[styles.sticker, selected ? styles.selected : null]}>
      <Text style={styles.emoji}>{item.emoji}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  placement: { position: 'absolute', transform: [{ translateX: -60 }, { translateY: -30 }], maxWidth: '90%' },
  sticker: { paddingHorizontal: 6, paddingVertical: 2 },
  emoji: { fontSize: 48 },
  selected: { borderWidth: 2, borderColor: '#FFFFFF', borderRadius: 8 },
});
