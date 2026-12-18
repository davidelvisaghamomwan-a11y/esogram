/** Edits v457.0 tool tray: 13 tools in the November 2026 order. */
import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { colors, radius } from '../theme';

export type EditorTool =
  | 'first-draft'
  | 'draw'
  | 'voiceover'
  | 'trim'
  | 'audio'
  | 'text'
  | 'stickers'
  | 'effects'
  | 'filters'
  | 'captions'
  | 'lut'
  | 'restyle'
  | 'overlay'
  | 'speed'
  | 'animate';

export type ToolDef = {
  id: EditorTool;
  label: string;
  icon: ComponentProps<typeof Ionicons>['name'];
};

export const EDITOR_TOOLS: ToolDef[] = [
  { id: 'text', label: 'Text', icon: 'text-outline' },
  { id: 'stickers', label: 'Stickers', icon: 'happy-outline' },
  { id: 'effects', label: 'Effects', icon: 'sparkles-outline' },
  { id: 'filters', label: 'Filters', icon: 'color-filter-outline' },
  { id: 'trim', label: 'Adjust clips', icon: 'cut-outline' },
  { id: 'voiceover', label: 'Voiceover', icon: 'mic-outline' },
  { id: 'captions', label: 'Captions', icon: 'chatbox-ellipses-outline' },
  { id: 'draw', label: 'Draw', icon: 'brush-outline' },
  { id: 'lut', label: 'LUT', icon: 'contrast-outline' },
  { id: 'restyle', label: 'Restyle', icon: 'brush-outline' },
  { id: 'overlay', label: 'Overlay', icon: 'layers-outline' },
  { id: 'speed', label: 'Speed', icon: 'speedometer-outline' },
  { id: 'animate', label: 'Animate', icon: 'aperture-outline' },
];

type Props = {
  activeTool: EditorTool | null;
  orientation?: 'horizontal' | 'vertical';
  onSelect: (tool: EditorTool) => void;
};

export function EditorToolbar({ activeTool, orientation = 'horizontal', onSelect }: Props) {
  if (orientation === 'vertical') {
    return (
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.vContent}>
        {EDITOR_TOOLS.map((tool) => {
          const active = activeTool === tool.id;
          const isDraft = tool.id === 'first-draft';
          return (
            <TouchableOpacity
              key={tool.id}
              style={[styles.vItem, active ? styles.vItemActive : null]}
              onPress={() => onSelect(tool.id)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={tool.label}>
              <Ionicons
                name={tool.icon}
                size={18}
                color={isDraft ? colors.firstDraft : active ? colors.primary : colors.text}
              />
              <Text style={[styles.vLabel, active ? styles.vLabelActive : null]}>{tool.label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    );
  }

  return (
    <View style={styles.hWrap}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.hContent}>
        {EDITOR_TOOLS.map((tool) => {
          const active = activeTool === tool.id;
          const isDraft = tool.id === 'first-draft';
          return (
            <TouchableOpacity
              key={tool.id}
              style={styles.hItem}
              onPress={() => onSelect(tool.id)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={tool.label}>
              <View
                style={[
                  styles.hIcon,
                  active ? styles.hIconActive : null,
                  isDraft ? styles.hIconDraft : null,
                ]}>
                <Ionicons
                  name={tool.icon}
                  size={20}
                  color={isDraft ? colors.firstDraft : active ? colors.text : colors.text}
                />
              </View>
              <Text
                numberOfLines={1}
                style={[
                  styles.hLabel,
                  active ? styles.vLabelActive : null,
                  isDraft ? { color: colors.firstDraft } : null,
                ]}>
                {tool.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  hWrap: {
    backgroundColor: colors.background,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  hContent: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 4,
  },
  hItem: {
    width: 68,
    alignItems: 'center',
    paddingVertical: 2,
  },
  hIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hIconActive: {
    backgroundColor: colors.primary,
  },
  hIconDraft: {
    borderWidth: 1,
    borderColor: colors.firstDraft,
  },
  hLabel: {
    color: colors.secondary,
    fontSize: 11,
    fontWeight: '600',
    marginTop: 5,
  },
  vContent: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    gap: 2,
  },
  vItem: {
    alignItems: 'center',
    gap: 3,
    minHeight: 52,
    justifyContent: 'center',
    borderRadius: radius.md,
  },
  vItemActive: {
    backgroundColor: 'rgba(0, 149, 246, 0.18)',
  },
  vLabel: {
    color: colors.text,
    fontSize: 11,
    textShadowColor: colors.background,
    textShadowRadius: 4,
    fontWeight: '600',
  },
  vLabelActive: {
    color: colors.text,
  },
});
