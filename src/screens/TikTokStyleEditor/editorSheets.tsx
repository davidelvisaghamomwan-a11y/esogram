import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SmartPressable as Pressable } from '@/components/SmartPressable';

export function EditorWhiteSheet({ title, close, children, accessory, fixedContent, canvasInteraction = false, shareLayout = false }: {
  title: string;
  close: () => void;
  children: ReactNode;
  accessory?: ReactNode;
  fixedContent?: ReactNode;
  canvasInteraction?: boolean;
  shareLayout?: boolean;
}) {
  const { bottom } = useSafeAreaInsets();
  return (
    <View style={styles.backdrop} pointerEvents="box-none">
      {canvasInteraction ? <View style={styles.scrim} pointerEvents="none" /> :
        <Pressable style={styles.scrim} accessibilityRole="button" accessibilityLabel={`Dismiss ${title}`} onPress={close} />}
      <View style={[styles.sheet, shareLayout && styles.shareSheet, { paddingBottom: shareLayout ? Math.max(bottom, 12) + 8 : bottom + 8 }]}>
        <View style={styles.header}>
          <Pressable onPress={close} accessibilityRole="button" accessibilityLabel={`Close ${title}`} style={styles.close}>
            <Ionicons name="close" size={24} color="#555" />
          </Pressable>
          <Text accessibilityRole="header" style={styles.title}>{title}</Text>
          <View style={styles.accessory}>{accessory}</View>
        </View>
        {fixedContent}
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
          {children}
        </ScrollView>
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
  shareSheet: { minHeight: '55%', maxHeight: '76%' },
  header: { paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 },
  title: { color: '#171717', fontSize: 18, fontWeight: '800' },
  close: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#F3F3F3', alignItems: 'center', justifyContent: 'center' },
  accessory: { width: 42 },
  content: { paddingHorizontal: 14, paddingVertical: 8, gap: 10 },
});
