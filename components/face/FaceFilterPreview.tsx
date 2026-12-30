/**
 * Face filter preview using native face detection + existing filter system.
 * Applies filters to detected face regions with adjustable intensity.
 */
import React, { useEffect, useState, useCallback, useRef } from 'react';
import { StyleSheet, View, Text, ScrollView, Pressable } from 'react-native';
import { Image } from 'expo-image';
import { detectNativeFaces, isNativeFaceArAvailable, NativeDetectedFace } from '@esogram/face-ar';
import { FilterPreview } from '@/components/filters/FilterPreview';
import { IntensitySlider } from '@/components/filters/IntensitySlider';
import { MaskOverlay } from './MaskOverlay';
import { MaskSelector } from './MaskSelector';
import { BeautyControls } from './BeautyControls';
import { CaptureControls } from './CaptureControls';
import { VideoPlayer } from './VideoPlayer';
import { useVideoCapture } from './useVideoCapture';
import { scaleParams, type FilterParams } from '@/lib/filters';
import type { ARMask } from '@/lib/masks';
import { useLayout } from '@/lib/layout';
import { useTheme } from '@/lib/theme';

interface FaceFilterPreviewProps {
  uri: string; // Image URI to filter
  onFilterChange?: (params: FilterParams) => void;
}

export function FaceFilterPreview({ uri, onFilterChange }: FaceFilterPreviewProps) {
  const { width } = useLayout();
  const theme = useTheme();
  
  const [faces, setFaces] = useState<NativeDetectedFace[]>([]);
  const [faceIntensity, setFaceIntensity] = useState(0.9);
  const [selectedFaceIndex, setSelectedFaceIndex] = useState(0);
  const [selectedMask, setSelectedMask] = useState<ARMask | null>(null);
  const [videoBlob, setVideoBlob] = useState<Blob | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [filterParams, setFilterParams] = useState<FilterParams>({
    brightness: 1.1,
    contrast: 1.0,
    saturation: 1.1,
    warmth: 0.2,
    vignette: 0,
    grain: 0,
    fade: 0,
    sepia: 0,
    grayscale: 0,
    tintColor: '#FFFFFF',
    tintIntensity: 0,
    skinSmoothness: 0,
    whitening: 0,
    eyeEnlargement: 0,
    faceSlimming: 0,
  });
  
  const detectionTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  
  // Detect faces when image changes
  useEffect(() => {
    let mounted = true;
    
    const detect = async () => {
      if (!isNativeFaceArAvailable()) {
        console.log('Native face AR not available on this platform');
        return;
      }
      
      try {
        const detectedFaces = await detectNativeFaces(uri);
        if (mounted) {
          setFaces(detectedFaces);
        }
      } catch (error) {
        console.error('Face detection failed:', error);
      }
    };
    
    // Debounce detection
    if (detectionTimeoutRef.current) {
      clearTimeout(detectionTimeoutRef.current);
    }
    detectionTimeoutRef.current = setTimeout(detect, 100);
    
    return () => {
      mounted = false;
      if (detectionTimeoutRef.current) {
        clearTimeout(detectionTimeoutRef.current);
      }
    };
  }, [uri]);
  
  // Update filter params based on intensity
  const updateFilter = useCallback((params: FilterParams, intensity: number) => {
    const scaled = scaleParams(params, intensity);
    setFilterParams(scaled);
    onFilterChange?.(scaled);
  }, [onFilterChange]);
  
  // Handle intensity change
  const handleIntensityChange = useCallback((value: number) => {
    setFaceIntensity(value);
    updateFilter(filterParams, value);
  }, [filterParams, updateFilter]);
  
  // Handle beauty params change
  const handleBeautyChange = useCallback((beautyParams: Partial<FilterParams>) => {
    setFilterParams((prev) => {
      const updated = { ...prev, ...beautyParams };
      updateFilter(updated, faceIntensity);
      return updated;
    });
  }, [faceIntensity, updateFilter]);
  
  // Video capture
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { startCapture, stopCapture, isRecording, duration, error: captureError } = useVideoCapture({
    canvasRef: canvasRef as React.RefObject<HTMLCanvasElement>,
  });
  
  const handleStopCapture = useCallback(async () => {
    setIsProcessing(true);
    const blob = await stopCapture();
    if (blob) {
      setVideoBlob(blob);
      const url = URL.createObjectURL(blob);
      setVideoUrl(url);
    }
    setIsProcessing(false);
  }, [stopCapture]);
  
  const handleSaveVideo = useCallback(() => {
    if (!videoUrl) return;
    const a = document.createElement('a');
    a.href = videoUrl;
    a.download = `esogram-filter-${Date.now()}.webm`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }, [videoUrl]);
  
  const handleShareVideo = useCallback(async () => {
    if (!videoBlob) return;
    if (navigator.share) {
      const file = new File([videoBlob], 'esogram-filter.webm', { type: 'video/webm' });
      await navigator.share({ files: [file] });
    } else {
      handleSaveVideo();
    }
  }, [videoBlob, handleSaveVideo]);
  
  // Selected face bounds for overlay
  const selectedFace = faces[selectedFaceIndex];
  
  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      {/* Image preview with filter */}
      <View style={styles.imageContainer}>
        <FilterPreview
          media={{ uri, type: 'image' }}
          params={filterParams}
          aspect="post"
          width={width}
          height={width * 0.8}
        />
        
        {/* Face detection overlay */}
        {faces.map((face, index) => (
          <Pressable
            key={index}
            style={[
              styles.faceOverlay,
              {
                left: face.bounds.x * width,
                top: face.bounds.y * width * 0.8,
                width: face.bounds.width * width,
                height: face.bounds.height * width * 0.8,
                borderColor: index === selectedFaceIndex ? '#00FF00' : 'rgba(0,255,0,0.5)',
                borderWidth: index === selectedFaceIndex ? 2 : 1,
              },
            ]}
            onPress={() => setSelectedFaceIndex(index)}
          />
        ))}
        
        {/* AR Mask overlay */}
        <MaskOverlay
          faces={faces}
          selectedMask={selectedMask}
          containerWidth={width}
          containerHeight={width * 0.8}
          faceIndex={selectedFaceIndex}
        />
        
        {/* Face count badge */}
        {faces.length > 0 && (
          <View style={[styles.badge, { backgroundColor: theme.surface }]}>
            <Text style={{ color: theme.text, fontSize: 12 }}>
              {faces.length} face{faces.length > 1 ? 's' : ''} detected
            </Text>
          </View>
        )}
      </View>
      
      {/* Controls */}
      <ScrollView style={styles.controls} showsVerticalScrollIndicator={false}>
        {/* Video preview (if recorded) */}
        {videoUrl && (
          <View style={styles.videoPreview}>
            <VideoPlayer
              videoUrl={videoUrl}
              width={width}
              height={width * 0.6}
            />
          </View>
        )}
        
        {/* Capture controls */}
        <CaptureControls
          isRecording={isRecording}
          duration={duration}
          isProcessing={isProcessing}
          error={captureError}
          onStartCapture={startCapture}
          onStopCapture={handleStopCapture}
          onSaveVideo={handleSaveVideo}
          onShareVideo={handleShareVideo}
          hasVideo={!!videoBlob}
        />
        
        {/* AR Mask selector */}
        <MaskSelector
          selectedMask={selectedMask}
          onSelect={setSelectedMask}
        />
        
        {/* Beauty controls */}
        <BeautyControls
          value={{
            skinSmoothness: filterParams.skinSmoothness,
            whitening: filterParams.whitening,
            eyeEnlargement: filterParams.eyeEnlargement,
            faceSlimming: filterParams.faceSlimming,
          }}
          onChange={(beauty) => handleBeautyChange(beauty)}
        />
        
        {/* Intensity slider */}
        <IntensitySlider
          value={faceIntensity}
          onChange={handleIntensityChange}
          surface="post"
          label="Filter Intensity"
        />
        
        {/* Face selection (if multiple) */}
        {faces.length > 1 && (
          <View style={styles.faceSelector}>
            <Text style={{ color: theme.textMuted, fontSize: 12, marginBottom: 8 }}>
              Selected face: {selectedFaceIndex + 1} of {faces.length}
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {faces.map((face, index) => (
                <Pressable
                  key={index}
                  onPress={() => setSelectedFaceIndex(index)}
                  style={[
                    styles.faceThumb,
                    {
                      borderColor: index === selectedFaceIndex ? '#00FF00' : theme.border,
                      backgroundColor: index === selectedFaceIndex ? 'rgba(0,255,0,0.1)' : theme.surface,
                    },
                  ]}
                >
                  <Text style={{ color: theme.text, fontSize: 12 }}>
                    Face {index + 1}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        )}
        
        {/* Face landmark info */}
        {selectedFace && (
          <View style={styles.landmarkInfo}>
            <Text style={{ color: theme.textMuted, fontSize: 11, marginBottom: 4 }}>
              Landmarks:
            </Text>
            {selectedFace.leftEye && (
              <Text style={{ color: theme.text, fontSize: 11 }}>
                👁️ Left eye: ({Math.round(selectedFace.leftEye.x * 100)}%, {Math.round(selectedFace.leftEye.y * 100)}%)
              </Text>
            )}
            {selectedFace.rightEye && (
              <Text style={{ color: theme.text, fontSize: 11 }}>
                👁️ Right eye: ({Math.round(selectedFace.rightEye.x * 100)}%, {Math.round(selectedFace.rightEye.y * 100)}%)
              </Text>
            )}
            {selectedFace.noseBase && (
              <Text style={{ color: theme.text, fontSize: 11 }}>
                👃 Nose: ({Math.round(selectedFace.noseBase.x * 100)}%, {Math.round(selectedFace.noseBase.y * 100)}%)
              </Text>
            )}
            {selectedFace.mouthBottom && (
              <Text style={{ color: theme.text, fontSize: 11 }}>
                👄 Mouth: ({Math.round(selectedFace.mouthBottom.x * 100)}%, {Math.round(selectedFace.mouthBottom.y * 100)}%)
              </Text>
            )}
          </View>
        )}
        
        {/* Platform warning */}
        {!isNativeFaceArAvailable() && (
          <View style={styles.warning}>
            <Text style={{ color: '#FF6B6B', fontSize: 12 }}>
              ⚠️ Face detection not available on this platform (iOS support coming soon)
            </Text>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  imageContainer: {
    position: 'relative',
  },
  faceOverlay: {
    position: 'absolute',
    borderRadius: 8,
  },
  badge: {
    position: 'absolute',
    top: 8,
    right: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    opacity: 0.9,
  },
  controls: {
    flex: 1,
    padding: 16,
  },
  videoPreview: {
    marginBottom: 16,
    borderRadius: 12,
    overflow: 'hidden',
  },
  faceSelector: {
    marginTop: 16,
  },
  faceThumb: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    marginRight: 8,
  },
  landmarkInfo: {
    marginTop: 16,
    padding: 12,
    borderRadius: 8,
    backgroundColor: 'rgba(0,0,0,0.05)',
  },
  warning: {
    marginTop: 16,
    padding: 12,
    borderRadius: 8,
    backgroundColor: 'rgba(255,107,107,0.1)',
  },
});