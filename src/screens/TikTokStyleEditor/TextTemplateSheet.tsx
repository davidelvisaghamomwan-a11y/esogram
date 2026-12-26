import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import type { TextAnimation, TextOverlay } from '@/src/types/create';
import { textOverlayStyle } from './overlays';
import {
  TEXT_ANIMATIONS,
  TEXT_TEMPLATES,
  TEXT_TEMPLATE_CATEGORIES,
  textTemplatePatchMatches,
  textTemplatePreviewItem,
  type TextTemplate,
  type TextTemplateCategory,
} from './textTemplates';

/**
 * Dark bottom sheet for choosing a built-in text look. Every tile previews the
 * real renderer style, and tapping a tile updates the text on the canvas.
 */
type TemplateTab = TextTemplateCategory | 'Animate';
const TEMPLATE_TABS: TemplateTab[] = [...TEXT_TEMPLATE_CATEGORIES, 'Animate'];

export function TextTemplateSheet({ item, onSelect, onAnimationChange, onClose }: {
  item: TextOverlay;
  onSelect: (template: TextTemplate) => void;
  onAnimationChange?: (animation: TextAnimation) => void;
  onClose: () => void;
}) {
  const { height: screenHeight, width: screenWidth } = useWindowDimensions();
  const { bottom } = useSafeAreaInsets();
  const [category, setCategory] = useState<TemplateTab>('All');
  const templates = useMemo(
    () => (category === 'All' ? TEXT_TEMPLATES : TEXT_TEMPLATES.filter((template) => template.category === category)),
    [category],
  );
  const selectedId = TEXT_TEMPLATES.find((template) => textTemplatePatchMatches(item, template))?.id ?? null;
  const cardWidth = Math.max(120, (screenWidth - 24 - 10) / 2);
  return (
    <View style={styles.backdrop} pointerEvents="box-none">
      <Pressable style={styles.dismiss} accessibilityRole="button" accessibilityLabel="Close text templates" onPress={onClose} />
      <View style={[styles.sheet, { maxHeight: screenHeight * 0.72, paddingBottom: Math.max(bottom, 12) + 8 }]}>
        <View pointerEvents="none" style={styles.handle} />
        <View style={styles.header}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close text templates" onPress={onClose} style={styles.iconButton}>
            <Ionicons name="chevron-down" size={22} color="#FFFFFF" />
          </Pressable>
          <View style={styles.heading}>
            <Text accessibilityRole="header" style={styles.title}>Text templates</Text>
            <Text style={styles.subtitle}>{category === 'Animate' ? 'Choose how your text moves' : 'Tap a style to update your text'}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Done choosing text template" onPress={onClose} style={styles.doneButton}>
            <Text style={styles.doneText}>Done</Text>
          </Pressable>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
          {TEMPLATE_TABS.map((name) => {
            const active = category === name;
            return (
              <Pressable key={name} accessibilityRole="tab" accessibilityLabel={name === 'Animate' ? 'Animate text' : `${name} text templates`}
                accessibilityState={{ selected: active }} onPress={() => setCategory(name)}
                style={[styles.tab, active && styles.tabActive]}>
                <Text style={[styles.tabText, active && styles.tabTextActive]}>{name === 'Animate' ? 'Animate' : name}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {category === 'Animate' ? (
          <ScrollView contentContainerStyle={styles.grid} showsVerticalScrollIndicator={false}>
            {TEXT_ANIMATIONS.map((animation) => {
              const selected = (item.animation ?? 'None') === animation.id;
              return (
                <Pressable key={animation.id} accessibilityRole="button" accessibilityLabel={`${animation.label} text animation`}
                  accessibilityState={{ selected }} onPress={() => onAnimationChange?.(animation.id)}
                  style={[styles.card, { width: cardWidth }]}>
                  <View style={[styles.preview, selected && styles.previewSelected]}>
                    <Text numberOfLines={1} adjustsFontSizeToFit
                      style={[textOverlayStyle({ ...item, text: animation.sample, animation: animation.id, scale: 1 }, 480), styles.previewText,
                        animation.id === 'Fade' && styles.animateFade, animation.id === 'Bounce' && styles.animateBounce,
                        animation.id === 'Glow' && styles.animateGlow, animation.id === 'Typewriter' && styles.animateType]}>
                      {animation.sample}
                    </Text>
                    {selected ? (
                      <View style={styles.checkBadge}>
                        <Ionicons name="checkmark" size={13} color="#111111" />
                      </View>
                    ) : null}
                  </View>
                  <Text numberOfLines={1} style={[styles.cardLabel, selected && styles.cardLabelSelected]}>{animation.label}</Text>
                </Pressable>
              );
            })}
            <Text style={styles.animateHint}>The motion plays on your text and in the saved video. Your font, colour and background stay the same.</Text>
          </ScrollView>
        ) : (
          <ScrollView contentContainerStyle={styles.grid} showsVerticalScrollIndicator={false}>
            {templates.map((template) => {
              const selected = selectedId === template.id;
              return (
                <Pressable key={template.id} accessibilityRole="button" accessibilityLabel={`${template.name} text template`}
                  accessibilityState={{ selected }} onPress={() => onSelect(template)}
                  style={[styles.card, { width: cardWidth }]}>
                  <View style={[styles.preview, selected && styles.previewSelected]}>
                    <Text numberOfLines={1} adjustsFontSizeToFit
                      style={[textOverlayStyle(textTemplatePreviewItem(template), 480), styles.previewText]}>
                      {template.sample}
                    </Text>
                    {selected ? (
                      <View style={styles.checkBadge}>
                        <Ionicons name="checkmark" size={13} color="#111111" />
                      </View>
                    ) : null}
                  </View>
                  <Text numberOfLines={1} style={[styles.cardLabel, selected && styles.cardLabelSelected]}>{template.name}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFillObject, zIndex: 15, justifyContent: 'flex-end' },
  dismiss: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.46)' },
  sheet: {
    backgroundColor: 'rgba(16,16,17,0.96)',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.12)',
  },
  handle: { alignSelf: 'center', width: 38, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.32)', marginBottom: 6 },
  header: { minHeight: 52, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 10 },
  iconButton: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' },
  heading: { flex: 1, gap: 1 },
  title: { color: '#FFFFFF', fontSize: 17, fontWeight: '700' },
  subtitle: { color: 'rgba(255,255,255,0.62)', fontSize: 12 },
  doneButton: { minHeight: 40, minWidth: 54, paddingHorizontal: 10, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' },
  doneText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  tabs: { gap: 8, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 10 },
  tab: { minHeight: 36, paddingHorizontal: 15, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  tabActive: { backgroundColor: '#FFFFFF' },
  tabText: { color: 'rgba(255,255,255,0.8)', fontSize: 13, fontWeight: '600' },
  tabTextActive: { color: '#111111', fontWeight: '800' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingHorizontal: 12, paddingBottom: 8 },
  card: { gap: 6 },
  preview: {
    height: 72,
    borderRadius: 16,
    backgroundColor: '#2A2A2D',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    overflow: 'hidden',
  },
  previewSelected: { borderColor: '#FFFFFF', backgroundColor: '#343438' },
  previewText: { textAlign: 'center' },
  checkBadge: {
    position: 'absolute', top: 7, right: 7, width: 22, height: 22, borderRadius: 11,
    backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center',
  },
  cardLabel: { color: 'rgba(255,255,255,0.66)', fontSize: 12, fontWeight: '600', textAlign: 'center' },
  cardLabelSelected: { color: '#FFFFFF', fontWeight: '800' },
  animateFade: { opacity: 0.55 },
  animateBounce: { transform: [{ translateY: -5 }] },
  animateGlow: { textShadowColor: '#25F4EE', textShadowOffset: { width: 0, height: 0 }, textShadowRadius: 12 },
  animateType: { letterSpacing: 2 },
  animateHint: { width: '100%', color: 'rgba(255,255,255,0.56)', fontSize: 12, lineHeight: 17, textAlign: 'center', paddingHorizontal: 12, paddingTop: 4 },
});
