/**
 * Simple face detection test - uses native module directly.
 */
import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView } from 'react-native';
import { Image } from 'expo-image';
import { detectNativeFaces, isNativeFaceArAvailable, NativeDetectedFace } from '@esogram/face-ar';
import { useTheme } from '@/lib/theme';

const TEST_IMAGES = [
  'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400',
  'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=400',
  'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=400',
];

export function FaceDetectionTest() {
  const theme = useTheme();
  const [selectedImage, setSelectedImage] = useState(TEST_IMAGES[0]);
  const [faces, setFaces] = useState<NativeDetectedFace[]>([]);
  const [isDetecting, setIsDetecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isAvailable = isNativeFaceArAvailable();
  
  const detect = async () => {
    if (!isAvailable) {
      setError('Native face detection not available on this platform');
      return;
    }
    
    setIsDetecting(true);
    setError(null);
    
    try {
      const detected = await detectNativeFaces(selectedImage);
      setFaces(detected);
      console.log('Detected faces:', detected);
    } catch (err) {
      console.error('Detection error:', err);
      setError(err instanceof Error ? err.message : 'Detection failed');
    } finally {
      setIsDetecting(false);
    }
  };
  
  useEffect(() => {
    detect();
  }, [selectedImage]);
  
  return (
    <ScrollView style={{ flex: 1, backgroundColor: theme.background }}>
      <View style={styles.container}>
        <Text style={[styles.title, { color: theme.text }]}>
          Face Detection Test
        </Text>
        
        <Text style={{ color: theme.textMuted, fontSize: 12, marginBottom: 8 }}>
          Native module: {isAvailable ? '✅ Available' : '❌ Not available'}
        </Text>
        
        {/* Image selection */}
        <View style={styles.imageRow}>
          {TEST_IMAGES.map((uri, index) => (
            <Pressable
              key={index}
              onPress={() => setSelectedImage(uri)}
              style={[
                styles.imageThumb,
                {
                  borderColor: uri === selectedImage ? '#00FF00' : theme.border,
                  backgroundColor: uri === selectedImage ? 'rgba(0,255,0,0.1)' : theme.surface,
                },
              ]}
            >
              <Text style={{ color: theme.text, fontSize: 10 }}>
                Image {index + 1}
              </Text>
            </Pressable>
          ))}
        </View>
        
        {/* Preview image with face overlay */}
        <View style={styles.previewContainer}>
          <Image
            source={{ uri: selectedImage }}
            style={styles.previewImage}
            contentFit="cover"
          />
          {faces.map((face, index) => (
            <View
              key={index}
              style={[
                styles.faceBox,
                {
                  left: `${face.bounds.x * 100}%`,
                  top: `${face.bounds.y * 100}%`,
                  width: `${face.bounds.width * 100}%`,
                  height: `${face.bounds.height * 100}%`,
                },
              ]}
            />
          ))}
        </View>
        
        {/* Detection status */}
        <Text style={{ color: theme.text, fontSize: 14, marginVertical: 12 }}>
          {isDetecting 
            ? '🔍 Detecting faces...' 
            : faces.length > 0 
              ? `✅ Found ${faces.length} face${faces.length > 1 ? 's' : ''}` 
              : '❌ No faces detected'}
        </Text>
        
        {error && (
          <Text style={{ color: '#FF6B6B', fontSize: 12, marginBottom: 8 }}>
            ⚠️ {error}
          </Text>
        )}
        
        {/* Face details */}
        {faces.length > 0 && (
          <View style={[styles.details, { backgroundColor: theme.surface }]}>
            <Text style={{ color: theme.text, fontWeight: '600', marginBottom: 8 }}>
              Detected faces:
            </Text>
            {faces.map((face, index) => (
              <View key={index} style={{ marginBottom: 12 }}>
                <Text style={{ color: theme.text, fontWeight: '500', marginBottom: 4 }}>
                  Face {index + 1}:
                </Text>
                <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                  • Bounds: {Math.round(face.bounds.x * 100)}%, {Math.round(face.bounds.y * 100)}%, {Math.round(face.bounds.width * 100)}%, {Math.round(face.bounds.height * 100)}%
                </Text>
                {face.leftEye && (
                  <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                    • Left eye: {Math.round(face.leftEye.x * 100)}%, {Math.round(face.leftEye.y * 100)}%
                  </Text>
                )}
                {face.rightEye && (
                  <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                    • Right eye: {Math.round(face.rightEye.x * 100)}%, {Math.round(face.rightEye.y * 100)}%
                  </Text>
                )}
                {face.noseBase && (
                  <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                    • Nose: {Math.round(face.noseBase.x * 100)}%, {Math.round(face.noseBase.y * 100)}%
                  </Text>
                )}
                {face.mouthBottom && (
                  <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                    • Mouth: {Math.round(face.mouthBottom.x * 100)}%, {Math.round(face.mouthBottom.y * 100)}%
                  </Text>
                )}
              </View>
            ))}
          </View>
        )}
        
        {/* Retest button */}
        <Pressable
          onPress={detect}
          disabled={isDetecting}
          style={[
            styles.button,
            { backgroundColor: isDetecting ? theme.border : '#007AFF' },
          ]}
        >
          <Text style={{ color: '#FFFFFF', fontWeight: '600' }}>
            {isDetecting ? 'Detecting...' : 'Retest Detection'}
          </Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 16,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 16,
  },
  imageRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  imageThumb: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
  },
  previewContainer: {
    position: 'relative',
    width: '100%',
    aspectRatio: 4 / 5,
    borderRadius: 8,
    overflow: 'hidden',
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
  faceBox: {
    position: 'absolute',
    borderWidth: 2,
    borderColor: '#00FF00',
    borderRadius: 4,
  },
  details: {
    padding: 16,
    borderRadius: 8,
    marginBottom: 16,
  },
  button: {
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
});