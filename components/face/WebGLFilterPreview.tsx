/**
 * WebGL-accelerated filter preview.
 * Renders image with filters applied via GPU shaders.
 */
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View, ActivityIndicator } from 'react-native';
import { useWebGLFilter } from './useWebGLFilter';
import type { FilterParams } from '@/lib/filters';

interface WebGLFilterPreviewProps {
  imageUri: string;
  params: FilterParams;
  width: number;
  height: number;
  faceBounds?: { x: number; y: number; width: number; height: number };
  fallbackComponent?: React.ReactNode;
}

export function WebGLFilterPreview({
  imageUri,
  params,
  width,
  height,
  faceBounds,
  fallbackComponent,
}: WebGLFilterPreviewProps) {
  const [isLoading, setIsLoading] = useState(true);
  const [imageLoaded, setImageLoaded] = useState(false);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const { canvasRef, applyFilter, isSupported } = useWebGLFilter({ width, height });

  // Load image
  useEffect(() => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      imageRef.current = img;
      setImageLoaded(true);
      setIsLoading(false);
    };
    img.onerror = () => {
      console.error('Failed to load image:', imageUri);
      setIsLoading(false);
    };
    img.src = imageUri;

    return () => {
      imageRef.current = null;
    };
  }, [imageUri]);

  // Apply filter when image or params change
  useEffect(() => {
    if (!imageLoaded || !imageRef.current || !isSupported) return;

    applyFilter(imageRef.current, params, faceBounds);
  }, [imageLoaded, params, faceBounds, applyFilter, isSupported]);

  // WebGL not supported - render fallback
  if (!isSupported && fallbackComponent) {
    return <>{fallbackComponent}</>;
  }

  return (
    <View style={[styles.container, { width, height }]}>
      {isLoading ? (
        <View style={[styles.loading, { width, height }]}>
          <ActivityIndicator size="large" color="#007AFF" />
        </View>
      ) : (
        <canvas
          ref={canvasRef}
          style={[styles.canvas, { width, height }]}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    overflow: 'hidden',
  },
  canvas: {
    display: 'block',
  },
  loading: {
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#1A1A1A',
  },
});