import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import type { ComponentProps, ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { TOUCH_TARGET } from '@/lib/layout';
import { editorChromeColors as chrome } from '@/lib/theme';
import type { EditorClip } from '@/src/types/create';

type Icon = ComponentProps<typeof Ionicons>['name'];

export const EDITOR_PINK = '#FF2856';

export function EditorIcon({ label, icon, mciIcon, glyph, onPress, disabled, selected, rail, bare, iconSize, hitSize, smallShadow, style }: {
  label: string;
  icon?: Icon;
  /** MaterialCommunityIcons glyph for tools such as the sticker icon. */
  mciIcon?: ComponentProps<typeof MaterialCommunityIcons>['name'];
  glyph?: string;
  onPress: () => void;
  disabled?: boolean;
  selected?: boolean;
  rail?: boolean;
  /** Draw the icon alone over the video, without the rail's round pill. */
  bare?: boolean;
  /** Glyph size in pixels; the rail uses 24 and the top bar uses 27. */
  iconSize?: number;
  /** Touch square in pixels; the default is the 48 px touch target. */
  hitSize?: number;
  /** A lighter drop shadow for bare icons over media, such as the Settings gear. */
  smallShadow?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled, selected }}
      onPress={onPress} disabled={disabled}
      style={[styles.icon, hitSize ? { width: hitSize, height: hitSize } : null, style, disabled && styles.disabled]}>
      {mciIcon ? (
        <MaterialCommunityIcons name={mciIcon} size={iconSize ?? (rail ? 24 : 27)} color="#FFFFFF" style={[styles.shadow, smallShadow && styles.shadowSmall]} />
      ) : icon ? <Ionicons name={icon} size={iconSize ?? (rail ? 24 : 27)} color={rail ? '#FFFFFF' : selected ? EDITOR_PINK : '#FFFFFF'} style={[styles.shadow, smallShadow && styles.shadowSmall]} /> : (
        <Text style={[styles.glyph, { fontSize: iconSize ?? 26 }, styles.shadow, smallShadow && styles.shadowSmall]}>{glyph}</Text>
      )}
    </Pressable>
  );
}

export function EditorDock({ clips, thumbnails, current, expanded, collapseSheet, busy, disabled = false, avatar, bottom, onToggle, onAdd,
  onSelect, onDelete, onStory, onNext, onLayout, children, trayToggle = true, showTray = true }: {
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
}) {
  const locked = busy || disabled;
  return (
    <View style={[styles.dock, { paddingBottom: bottom + 8 }]} onLayout={(e) => onLayout(e.nativeEvent.layout.height)}>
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
      <View style={styles.actions}>
        <Pressable accessibilityRole="button" accessibilityLabel="Your Story" onPress={onStory} disabled={locked}
          accessibilityState={{ disabled: locked }} style={[styles.publish, styles.story, locked && styles.disabled]}>
          {avatar ? <Image source={{ uri: avatar }} style={styles.avatar} contentFit="cover" /> : (
            <Ionicons name="person-circle-outline" size={27} color="#000000" />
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
  tool: { borderRadius: TOUCH_TARGET / 2, backgroundColor: chrome.tool },
  glyph: { color: '#FFFFFF', fontSize: 26, fontWeight: '700' },
  shadow: { textShadowColor: '#000000', textShadowRadius: 5, textShadowOffset: { width: 0, height: 1 } },
  shadowSmall: { textShadowColor: 'rgba(0,0,0,0.45)', textShadowRadius: 3, textShadowOffset: { width: 0, height: 1 } },
  disabled: { opacity: 0.5 },
  dock: { marginTop: 'auto', backgroundColor: chrome.dock, borderTopWidth: StyleSheet.hairlineWidth, borderColor: chrome.hairline, paddingHorizontal: 14, gap: 6 },
  toggle: { alignItems: 'center' },
  slides: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', gap: 8, paddingHorizontal: 6 },
  thumb: { width: TOUCH_TARGET, height: TOUCH_TARGET, borderRadius: 10, backgroundColor: chrome.control, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderWidth: 2, borderColor: 'transparent' },
  thumbSelected: { borderColor: '#FFFFFF' },
  actions: { flexDirection: 'row', gap: 8, paddingTop: 7 },
  publish: { flex: 1, borderRadius: 32, minHeight: TOUCH_TARGET, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 7 },
  story: { backgroundColor: '#FFFFFF' },
  next: { backgroundColor: '#FE2C55' },
  avatar: { width: 28, height: 28, borderWidth: 2, borderColor: '#27C8ED', borderRadius: 15 },
  buttonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  storyText: { color: '#000000' },
});
