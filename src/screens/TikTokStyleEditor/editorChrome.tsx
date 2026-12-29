import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import type { ComponentProps, ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { TOUCH_TARGET } from '@/lib/layout';
import { editorChromeColors as chrome } from '@/lib/theme';
import { fonts2026 } from '@/src/theme/fonts2026';
import type { EditorClip } from '@/src/types/create';

type Icon = ComponentProps<typeof Ionicons>['name'];

export const EDITOR_PINK = '#FF2856';

/** Three overlapping outlined circles used by the TikTok filter rail button. */
export function FilterClusterIcon({ color = chrome.text }: { color?: string }) {
  return (
    <View style={styles.filterCluster} accessibilityElementsHidden importantForAccessibility="no">
      <View style={[styles.filterCircle, { borderColor: color, top: 1, left: 6 }]} />
      <View style={[styles.filterCircle, { borderColor: color, top: 8, left: 1 }]} />
      <View style={[styles.filterCircle, { borderColor: color, top: 8, left: 11 }]} />
    </View>
  );
}

/** Rounded play card with a sparkle, the TikTok AutoCut rail button. */
export function AutoCutRailIcon({ color = chrome.text }: { color?: string }) {
  return (
    <View style={styles.autoCutIcon} accessibilityElementsHidden importantForAccessibility="no">
      <View style={[styles.autoCutCard, { borderColor: color }]}>
        <Ionicons name="play" size={11} color={color} style={styles.autoCutPlay} />
      </View>
      <Ionicons name="sparkles" size={9} color={color} style={styles.autoCutSparkle} />
    </View>
  );
}

export function EditorIcon({ label, icon, glyph, iconNode, onPress, disabled, selected, rail, railTitle, iconOnly, compact }: {
  label: string;
  icon?: Icon;
  glyph?: string;
  iconNode?: ReactNode;
  onPress: () => void;
  disabled?: boolean;
  selected?: boolean;
  rail?: boolean;
  railTitle?: string;
  /** Keeps the icon size but hides the text label, like the TikTok video rail. */
  iconOnly?: boolean;
  /** Shortens the labeled rail button so the expanded photo rail fits on screen. */
  compact?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled, selected }}
      onPress={onPress} disabled={disabled} hitSlop={rail ? { top: 10, bottom: 10, left: 10, right: 10 } : undefined}
      style={[styles.icon, rail && styles.tool, railTitle && styles.labeledTool, compact && styles.compactTool, disabled && styles.disabled]}>
      {iconNode ? iconNode : icon ? <Ionicons name={icon} size={railTitle ? 22 : rail ? 30 : 27} color={rail ? chrome.text : selected ? EDITOR_PINK : chrome.text} style={styles.shadow} /> : (
        <Text style={[styles.glyph, styles.shadow]}>{glyph}</Text>
      )}
      {railTitle && !iconOnly ? <Text numberOfLines={1} style={[styles.railTitle, styles.shadow]}>{railTitle}</Text> : null}
    </Pressable>
  );
}

export function EditorDock({ clips, thumbnails, current, expanded, collapseSheet, busy, disabled = false, avatar, bottom, onToggle, onAdd,
  onSelect, onDelete, onStory, onNext, onLayout, children, trayToggle = true, showTray = true, transparent = false, storySelected = false, photo = false, video = false, storyLabel = 'Your Story' }: {
  clips: EditorClip[];
  thumbnails: Record<string, string>;
  current: number;
  expanded: boolean;
  collapseSheet?: boolean;
  busy: boolean;
  /** True until the active media has loaded; disables Your Story and Next. */
  disabled?: boolean;
  /** Photo carousel uses the TikTok black tray and rounded rectangle buttons. */
  photo?: boolean;
  avatar?: string;
  bottom: number;
  onToggle: () => void;
  onAdd: () => void;
  onSelect: (index: number) => void;
  onDelete: (index: number) => void;
  onStory: () => void;
  onNext: () => void;
  onLayout: (height: number) => void;
  children?: ReactNode;
  /** False hides the chevron that opens the clip strip (video editor default). */
  trayToggle?: boolean;
  /** False hides the clip strip and add tile even when expanded. */
  showTray?: boolean;
  transparent?: boolean;
  storySelected?: boolean;
  /** Video edit screen uses the dark Story pill and the Next arrow. */
  video?: boolean;
  storyLabel?: string;
}) {
  const locked = busy || disabled;
  return (
    <View pointerEvents={transparent ? "box-none" : "auto"} style={[styles.dock, transparent && styles.clearDock, photo && styles.dockPhoto, { paddingBottom: bottom + 8 }]} onLayout={(e) => onLayout(e.nativeEvent.layout.height)}>
      {children}
      {trayToggle ? (
        <View style={styles.toggle}>
          <EditorIcon label={collapseSheet ? 'Collapse templates' : expanded ? 'Collapse slides' : 'Expand slides'}
            icon={expanded || collapseSheet ? 'chevron-down' : 'chevron-up'} onPress={onToggle} />
        </View>
      ) : null}
      {expanded && showTray ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.slides}>
          {clips.map((clip, index) => {
            const uri = clip.type === 'photo' ? clip.uri : thumbnails[clip.uri];
            const seconds = Math.ceil(clip.end);
            const badge = storySelected ? (clip.type === 'photo' ? '15s' : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`) : null;
            return (
              <Pressable key={clip.id} accessibilityRole="button" accessibilityLabel={`Slide ${index + 1}${badge ? `, ${badge}` : ''}`}
                accessibilityState={{ selected: current === index }} disabled={busy}
                onPress={() => onSelect(index)} onLongPress={clips.length > 1 ? () => onDelete(index) : undefined}
                style={[styles.thumb, current === index && styles.thumbSelected]}>
                {uri ? <Image source={{ uri }} contentFit="cover" style={StyleSheet.absoluteFill} /> : (
                  <Ionicons name="videocam-outline" size={22} color="#FFFFFF" />
                )}
                {badge ? <Text style={styles.badge}>{badge}</Text> : null}
              </Pressable>
            );
          })}
          <Pressable accessibilityRole="button" accessibilityLabel="Add media" onPress={onAdd}
            disabled={busy || clips.length >= 20} style={[styles.thumb, clips.length >= 20 && styles.disabled]}>
            <Ionicons name="add" size={28} color="#FFFFFF" />
          </Pressable>
        </ScrollView>
      ) : null}
      <View style={styles.actions}>
        <Pressable accessibilityRole="button" accessibilityLabel={storyLabel} onPress={onStory} disabled={locked}
          accessibilityState={{ disabled: locked }} style={[styles.publish, styles.story, video && styles.storyDark, photo && styles.publishPhoto, locked && styles.disabled]}>
          {avatar ? <Image source={{ uri: avatar }} style={styles.avatar} contentFit="cover" /> : (
            <Ionicons name="person-circle-outline" size={27} color={chrome.onLight} />
          )}
          <Text style={[styles.buttonText, styles.storyText, video && styles.videoText]}>{storyLabel}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Next" onPress={onNext} disabled={locked}
          accessibilityState={{ disabled: locked }} style={[styles.publish, styles.next, photo && styles.publishPhoto, locked && styles.disabled]}>
          <Text style={styles.buttonText}>Next</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  icon: { width: TOUCH_TARGET, height: TOUCH_TARGET, alignItems: 'center', justifyContent: 'center' },
  tool: { backgroundColor: 'transparent' },
  filterCluster: { width: 24, height: 22, position: 'relative' },
  filterCircle: { position: 'absolute', width: 11, height: 11, borderRadius: 6, borderWidth: 1.8 },
  autoCutIcon: { width: 24, height: 24, position: 'relative' },
  autoCutCard: { position: 'absolute', left: 1, top: 3, width: 19, height: 17, borderWidth: 1.8, borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
  autoCutPlay: { marginLeft: 1 },
  autoCutSparkle: { position: 'absolute', right: -1, top: 0 },
  labeledTool: { width: '100%', paddingHorizontal: 2, gap: 1 },
  compactTool: { height: 42 },
  railTitle: { color: chrome.text, fontSize: 10, fontWeight: '700', textAlign: 'center' },
  glyph: { color: chrome.text, fontFamily: fonts2026.sansSemiBold, fontSize: 22, fontWeight: '600', letterSpacing: -0.5 },
  shadow: { textShadowColor: chrome.iconShadow, textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } },
  disabled: { opacity: 0.5 },
  clearDock: { backgroundColor: 'transparent', borderTopWidth: 0 },
  dock: { marginTop: 'auto', backgroundColor: chrome.canvas, borderTopWidth: 0, paddingHorizontal: 13, gap: 6 },
  dockPhoto: { backgroundColor: '#000000', borderTopWidth: 0 },
  toggle: { alignItems: 'center' },
  slides: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', gap: 8, paddingHorizontal: 6 },
  thumb: { width: TOUCH_TARGET, height: TOUCH_TARGET, borderRadius: 10, backgroundColor: chrome.control, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderWidth: 2, borderColor: 'transparent' },
  badge: { position: 'absolute', bottom: 0, right: 1, color: chrome.text, backgroundColor: chrome.control, fontSize: 10 },
  thumbSelected: { borderColor: '#FFFFFF' },
  actions: { flexDirection: 'row', gap: 8, paddingTop: 7 },
  publish: { flex: 1, borderRadius: 12, minHeight: 48, height: 48, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 7 },
  publishPhoto: { borderRadius: 12 },
  story: { backgroundColor: chrome.text },
  storyDark: { backgroundColor: chrome.text },
  next: { backgroundColor: chrome.actionBlue },
  avatar: { width: 28, height: 28, borderWidth: 2, borderColor: chrome.actionBlue, borderRadius: 15 },
  buttonText: { color: chrome.text, fontFamily: fonts2026.sansSemiBold, fontSize: 15, fontWeight: '600' },
  storyText: { color: chrome.actionText },
  videoText: { color: chrome.actionText },
});
