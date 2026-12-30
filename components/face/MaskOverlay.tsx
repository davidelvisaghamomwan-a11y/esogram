/**
 * Renders AR masks on detected faces.
 * Masks follow facial landmarks and scale with face size.
 */
import React from 'react';
import { StyleSheet, View, Image } from 'react-native';
import type { NativeDetectedFace } from '@esogram/face-ar';
import { ARMask, calculateMaskPosition } from '@/lib/masks';

interface MaskOverlayProps {
  faces: NativeDetectedFace[];
  selectedMask: ARMask | null;
  containerWidth: number;
  containerHeight: number;
  /** Index of face to apply mask to (-1 = all faces) */
  faceIndex?: number;
}

export function MaskOverlay({
  faces,
  selectedMask,
  containerWidth,
  containerHeight,
  faceIndex = -1,
}: MaskOverlayProps) {
  if (!selectedMask || faces.length === 0) return null;

  // Determine which faces to render masks on
  const facesToRender = faceIndex >= 0 
    ? [faces[faceIndex]].filter(Boolean)
    : faces;

  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { zIndex: 10 }]}>
      {facesToRender.map((face, index) => {
        const position = calculateMaskPosition(
          selectedMask,
          face,
          containerWidth,
          containerHeight
        );

        return (
          <View
            key={index}
            style={[
              styles.mask,
              {
                left: position.left,
                top: position.top,
                width: position.width,
                height: position.height,
                transform: [{ rotate: `${position.rotation}deg` }],
              },
            ]}>
            <Image
              source={selectedMask.source}
              style={styles.maskImage}
              resizeMode="contain"
            />
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  mask: {
    position: 'absolute',
  },
  maskImage: {
    width: '100%',
    height: '100%',
  },
});