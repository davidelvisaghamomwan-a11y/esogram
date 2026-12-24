import { DraftPill } from './DraftPill';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import type { ComponentProps, ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { TOUCH_TARGET } from '@/lib/layout';
import { editorChromeColors as chrome } from '@/lib/theme';
import { fonts2026 } from '@/src/theme/fonts2026';
import type { EditorClip } from '@/src/types/create';

type Icon = ComponentProps<typeof Ionicons>['name'];

export const EDITOR_PINK = '#FF2856';

export function EditorIcon({ label, icon, glyph, artwork, onPress, disabled, selected, rail, railTitle }: {
  label: string;
  icon?: Icon;
  glyph?: string;
  artwork?: 'filters' | 'effects';
  onPress: () => void;
  disabled?: boolean;
  selected?: boolean;
  rail?: boolean;
  railTitle?: string;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled, selected }}
      onPress={onPress} disabled={disabled} hitSlop={rail ? { top: 10, bottom: 10, left: 10, right: 10 } : undefined}
      style={[styles.icon, rail && styles.tool, railTitle && styles.labeledTool, disabled && styles.disabled]}>
      {artwork ? (
        <View accessible={false} aria-hidden pointerEvents="none" style={[styles.colorIcon, railTitle && styles.colorIconCompact]}>
          {artwork === 'filters' ? (
            <>
              <View style={[styles.filterCircle, styles.filterTop]} />
              <View style={[styles.filterCircle, styles.filterLeft]} />
              <View style={[styles.filterCircle, styles.filterRight]} />
            </>
          ) : (
            <>
              {Platform.OS === 'web'
                ? <Text style={styles.effectStar}>✦</Text>
                : <Ionicons name="sparkles" size={28} color={chrome.effectGold} style={styles.shadow} />}
              <Text style={[styles.effectAccent, styles.effectAccentLeft]}>✦</Text>
              <Text style={[styles.effectAccent, styles.effectAccentRight]}>✦</Text>
            </>
          )}
        </View>
      ) : icon ? <Ionicons name={icon} size={railTitle ? 22 : rail ? 30 : 27} color={rail ? chrome.text : selected ? EDITOR_PINK : chrome.text} style={styles.shadow} /> : (
        <Text style={[styles.glyph, styles.shadow]}>{glyph}</Text>
      )}
      {railTitle ? <Text numberOfLines={1} style={[styles.railTitle, styles.shadow]}>{railTitle}</Text> : null}
    </Pressable>
  );
}

export function EditorDock({ onDrafts, clips, thumbnails, current, expanded, collapseSheet, busy, disabled = false, avatar, bottom, onToggle, onAdd,
  onSelect, onDelete, onStory, onNext, onLayout, children, trayToggle = true, showTray = true, transparent = false }: {
  onDrafts: () => void;
  clips: EditorClip[];
  thumbnails: Record<string, string>;
  current: number;
  expanded: boolean;
  collapseSheet?: boolean;
  busy: boolean;
  /** True until the active media has loaded; disables Your Story and Next. */
  disabled?: boolean;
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
}) {
  const locked = busy || disabled;
  return (
    <View pointerEvents={transparent ? "box-none" : "auto"} style={[styles.dock, transparent && styles.clearDock, { paddingBottom: bottom + 8 }]} onLayout={(e) => onLayout(e.nativeEvent.layout.height)}>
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
            return (
              <Pressable key={clip.id} accessibilityRole="button" accessibilityLabel={`Slide ${index + 1}`}
                accessibilityState={{ selected: current === index }} disabled={busy}
                onPress={() => onSelect(index)} onLongPress={clips.length > 1 ? () => onDelete(index) : undefined}
                style={[styles.thumb, current === index && styles.thumbSelected]}>
                {uri ? <Image source={{ uri }} contentFit="cover" style={StyleSheet.absoluteFill} /> : (
                  <Ionicons name="videocam-outline" size={22} color="#FFFFFF" />
                )}
              </Pressable>
            );
          })}
          <Pressable accessibilityRole="button" accessibilityLabel="Add media" onPress={onAdd}
            disabled={busy || clips.length >= 20} style={[styles.thumb, clips.length >= 20 && styles.disabled]}>
            <Ionicons name="add" size={28} color="#FFFFFF" />
          </Pressable>
        </ScrollView>
      ) : null}
      {!busy && <DraftPill onPress={onDrafts} />}
      <View style={styles.actions}>
        <Pressable accessibilityRole="button" accessibilityLabel="Your Story" onPress={onStory} disabled={locked}
          accessibilityState={{ disabled: locked }} style={[styles.publish, styles.story, locked && styles.disabled]}>
          {avatar ? <Image source={{ uri: avatar }} style={styles.avatar} contentFit="cover" /> : (
            <Ionicons name="person-circle-outline" size={27} color="#171717" />
          )}
          <Text style={[styles.buttonText, styles.storyText]}>Your Story</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Next" onPress={onNext} disabled={locked}
          accessibilityState={{ disabled: locked }} style={[styles.publish, styles.next, locked && styles.disabled]}>
          <Text style={styles.buttonText}>Next</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  icon: { width: TOUCH_TARGET, height: TOUCH_TARGET, alignItems: 'center', justifyContent: 'center' },
  tool: { backgroundColor: 'transparent' },
  labeledTool: { width: '100%', paddingHorizontal: 2, gap: 1 },
  colorIcon: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  colorIconCompact: { width: 30, height: 30, transform: [{ scale: 0.88 }] },
  filterCircle: { position: 'absolute', width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: chrome.iconOutline },
  filterTop: { top: 1, left: 8, backgroundColor: chrome.filterPink },
  filterLeft: { top: 14, left: 1, backgroundColor: chrome.filterBlue },
  filterRight: { top: 14, left: 15, backgroundColor: chrome.filterYellow },
  effectStar: { color: chrome.effectGold, fontSize: 34, lineHeight: 37, fontWeight: '900', textShadowColor: chrome.iconOutline, textShadowRadius: 3, textShadowOffset: { width: 0, height: 1 } },
  effectAccent: { position: 'absolute', fontSize: 12, lineHeight: 14, fontWeight: '900', textShadowColor: chrome.iconOutline, textShadowRadius: 2, textShadowOffset: { width: 0, height: 1 } },
  effectAccentLeft: { left: 0, bottom: 0, color: chrome.effectPink },
  effectAccentRight: { right: 0, top: 0, color: chrome.effectBlue },
  railTitle: { color: chrome.text, fontSize: 10, fontWeight: '700', textAlign: 'center' },
  glyph: { color: chrome.text, fontFamily: fonts2026.sansSemiBold, fontSize: 22, fontWeight: '600', letterSpacing: -0.5 },
  shadow: { textShadowColor: chrome.iconShadow, textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } },
  disabled: { opacity: 0.5 },
  clearDock: { backgroundColor: 'transparent', borderTopWidth: 0 },
  dock: { marginTop: 'auto', backgroundColor: chrome.dock, borderTopWidth: StyleSheet.hairlineWidth, borderColor: chrome.hairline, paddingHorizontal: 14, gap: 6 },
  toggle: { alignItems: 'center' },
  slides: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', gap: 8, paddingHorizontal: 6 },
  thumb: { width: TOUCH_TARGET, height: TOUCH_TARGET, borderRadius: 10, backgroundColor: chrome.control, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderWidth: 2, borderColor: 'transparent' },
  thumbSelected: { borderColor: '#FFFFFF' },
  actions: { flexDirection: 'row', gap: 8, paddingTop: 7 },
  publish: { flex: 1, borderRadius: 32, minHeight: TOUCH_TARGET, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 7 },
  story: { backgroundColor: '#FFFFFF' },
  next: { backgroundColor: chrome.primary },
  avatar: { width: 28, height: 28, borderWidth: 2, borderColor: '#27C8ED', borderRadius: 15 },
  buttonText: { color: chrome.text, fontFamily: fonts2026.sansSemiBold, fontSize: 15, fontWeight: '600' },
  storyText: { color: chrome.actionText },
});
