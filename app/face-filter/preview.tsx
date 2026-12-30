/**
 * Face filter test screen - demonstrates native face detection + filters.
 */
import React, { useState } from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { FaceFilterPreview } from '@/components/face/FaceFilterPreview';
import { useLayout } from '@/lib/layout';
import { useTheme } from '@/lib/theme';
import { go, goBack } from '@/utils/navigation';

const SAMPLE_IMAGES = [
  'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400',
  'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=400',
  'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=400',
];

export default function FaceFilterPreviewScreen() {
  const { width } = useLayout();
  const theme = useTheme();
  const params = useLocalSearchParams<{ uri?: string }>();
  
  const [selectedUri, setSelectedUri] = useState(
    typeof params.uri === 'string' && params.uri 
      ? params.uri 
      : SAMPLE_IMAGES[0]
  );
  
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      {/* Header */}
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable onPress={() => goBack('/create')} style={styles.icon} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Face Filter</Text>
        <View style={styles.icon} />
      </View>
      
      {/* Image picker */}
      <View style={styles.imagePicker}>
        <Text style={{ color: theme.textMuted, fontSize: 12, marginBottom: 8 }}>
          Select an image to test face detection:
        </Text>
        <View style={styles.sampleRow}>
          {SAMPLE_IMAGES.map((uri, index) => (
            <Pressable
              key={index}
              onPress={() => setSelectedUri(uri)}
              style={[
                styles.sampleThumb,
                {
                  borderColor: uri === selectedUri ? '#00FF00' : theme.border,
                  backgroundColor: uri === selectedUri ? 'rgba(0,255,0,0.1)' : theme.surface,
                },
              ]}
            >
              <Text style={{ color: theme.text, fontSize: 12 }}>
                Face {index + 1}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
      
      {/* Face filter preview */}
      <FaceFilterPreview uri={selectedUri} />
      
      {/* Info bar */}
      <View style={[styles.infoBar, { borderTopColor: theme.border }]}>
        <Text style={{ color: theme.textMuted, fontSize: 11, textAlign: 'center' }}>
          Native face detection via Google ML Kit (Android). Adjust intensity slider to control filter strength.
        </Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  icon: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 17,
    fontWeight: '600',
  },
  imagePicker: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  sampleRow: {
    flexDirection: 'row',
    gap: 8,
  },
  sampleThumb: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
  },
  infoBar: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderTopWidth: 1,
  },
});