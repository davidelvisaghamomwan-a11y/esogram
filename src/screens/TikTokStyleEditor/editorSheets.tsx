import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SmartPressable as Pressable } from '@/components/SmartPressable';

export function EditorWhiteSheet({ title, close, children, accessory, canvasInteraction = false, height, footer }: {
  title: string;
  close: () => void;
  children: ReactNode;
  accessory?: ReactNode;
  canvasInteraction?: boolean;
  /** Fixed sheet height in pixels; the default hugs the content up to 80% of the screen. */
  height?: number;
  /** Sticky row below the scrolling content, such as a Send button. */
  footer?: ReactNode;
}) {
  const { bottom } = useSafeAreaInsets();
  return (
    <View style={styles.backdrop} pointerEvents="box-none">
      {canvasInteraction ? <View style={styles.scrim} pointerEvents="none" /> :
        <Pressable style={styles.scrim} accessibilityRole="button" accessibilityLabel={`Dismiss ${title}`} onPress={close} />}
      <View style={[styles.sheet, { paddingBottom: bottom + 8 }, height ? { height, maxHeight: height } : null]}>
        <View style={styles.header}>
          <Pressable onPress={close} accessibilityRole="button" accessibilityLabel={`Close ${title}`} style={styles.close}>
            <Ionicons name="close" size={24} color="#555" />
          </Pressable>
          <Text accessibilityRole="header" style={styles.title}>{title}</Text>
          <View style={styles.accessory}>{accessory}</View>
        </View>
        <ScrollView style={height ? styles.fill : undefined} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
          {children}
        </ScrollView>
        {footer}
      </View>
    </View>
  );
}

export function EditorSlidePreview({ uri, video, label }: { uri?: string; video?: boolean; label?: string }) {
  if (uri) return <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" />;
  return <Ionicons name={video ? 'videocam-outline' : 'image-outline'} size={24} color="#fff" accessibilityLabel={label} />;
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFillObject, zIndex: 8, justifyContent: 'flex-end' },
  scrim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.30)' },
  sheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: 8, maxHeight: '80%' },
  fill: { flex: 1 },
  header: { paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 },
  title: { color: '#171717', fontSize: 18, fontWeight: '800' },
  close: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#F3F3F3', alignItems: 'center', justifyContent: 'center' },
  accessory: { width: 42 },
  content: { paddingHorizontal: 14, paddingVertical: 8, gap: 10 },
});
