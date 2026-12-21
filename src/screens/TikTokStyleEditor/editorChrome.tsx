import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import type { ComponentProps, ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import type { EditorClip } from '@/src/types/create';

type Icon = ComponentProps<typeof Ionicons>['name'];

export const EDITOR_PINK = '#FF2856';

export function EditorIcon({ label, icon, glyph, onPress, disabled, selected }: {
  label: string;
  icon?: Icon;
  glyph?: string;
  onPress: () => void;
  disabled?: boolean;
  selected?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled, selected }}
      onPress={onPress} disabled={disabled} style={[styles.icon, disabled && styles.disabled]}>
      {icon ? <Ionicons name={icon} size={28} color={selected ? EDITOR_PINK : '#FFFFFF'} style={styles.shadow} /> : (
        <Text style={[styles.glyph, styles.shadow]}>{glyph}</Text>
      )}
    </Pressable>
  );
}

export function EditorDock({ clips, thumbnails, current, expanded, busy, disabled = false, avatar, bottom, onToggle, onAdd,
  onSelect, onDelete, onStory, onNext, onLayout, children }: {
  clips: EditorClip[];
  thumbnails: Record<string, string>;
  current: number;
  expanded: boolean;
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
}) {
  const locked = busy || disabled;
  return (
    <View style={[styles.dock, { paddingBottom: bottom + 8 }]} onLayout={(e) => onLayout(e.nativeEvent.layout.height)}>
      {children}
      <View style={styles.toggle}>
        <EditorIcon label={expanded ? 'Collapse slides' : 'Expand slides'}
          icon={expanded ? 'chevron-down' : 'chevron-up'} onPress={onToggle} />
      </View>
      {expanded ? (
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
  icon: { width: 46, height: 42, alignItems: 'center', justifyContent: 'center' },
  glyph: { color: '#FFFFFF', fontSize: 26, fontWeight: '700' },
  shadow: { textShadowColor: '#000000', textShadowRadius: 5, textShadowOffset: { width: 0, height: 1 } },
  disabled: { opacity: 0.5 },
  dock: { marginTop: 'auto', backgroundColor: '#000000', paddingHorizontal: 12, gap: 8 },
  toggle: { alignItems: 'center' },
  slides: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', gap: 8, paddingHorizontal: 6 },
  thumb: { width: 48, height: 48, borderRadius: 9, backgroundColor: '#272727', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderWidth: 2, borderColor: 'transparent' },
  thumbSelected: { borderColor: '#FFFFFF' },
  actions: { flexDirection: 'row', gap: 6, paddingTop: 6 },
  publish: { flex: 1, borderRadius: 32, minHeight: 48, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 7 },
  story: { backgroundColor: '#FFFFFF' },
  next: { backgroundColor: EDITOR_PINK },
  avatar: { width: 28, height: 28, borderWidth: 2, borderColor: '#27C8ED', borderRadius: 15 },
  buttonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  storyText: { color: '#171717' },
});
