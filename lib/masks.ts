/**
 * AR mask definitions for face filters.
 * Masks follow facial landmarks (eyes, nose, mouth) detected by native module.
 */
import type { NativeDetectedFace } from '@esogram/face-ar';

export type MaskAnchor = 
  | 'eyes'           // Positioned between eyes (glasses, sunglasses)
  | 'forehead-chin'  // Spans from forehead to chin (bunny ears, hats)
  | 'nose-mouth'     // Around nose and mouth (masks, beards)
  | 'full-face';     // Covers entire face (full masks)

export interface ARMask {
  id: string;
  name: string;
  /** Image source - PNG with transparent background */
  source: { uri: string } | number;
  /** Where the mask anchors on the face */
  anchor: MaskAnchor;
  /** Width relative to face bounds (1.0 = face width) */
  widthFactor: number;
  /** Height relative to face bounds (1.0 = face height) */
  heightFactor: number;
  /** Vertical offset (-1 to 1, negative = higher) */
  verticalOffset: number;
  /** Horizontal offset (-1 to 1) */
  horizontalOffset: number;
  /** Rotation in degrees */
  rotation?: number;
}

/**
 * Predefined AR masks.
 * Note: PNG assets need to be added to assets/images/masks/
 * For now, we use placeholder colors - replace with real PNGs.
 */
export const AR_MASKS: ARMask[] = [
  {
    id: 'bunny-ears',
    name: 'Bunny Ears',
    source: { uri: 'https://via.placeholder.com/200x200/FFB6C1/FFFFFF?text=🐰' },
    anchor: 'forehead-chin',
    widthFactor: 1.4,
    heightFactor: 1.2,
    verticalOffset: -0.3,
    horizontalOffset: 0,
  },
  {
    id: 'sunglasses',
    name: 'Sunglasses',
    source: { uri: 'https://via.placeholder.com/200x80/000000/FFFFFF?text=🕶️' },
    anchor: 'eyes',
    widthFactor: 1.3,
    heightFactor: 0.4,
    verticalOffset: 0,
    horizontalOffset: 0,
  },
  {
    id: 'cat-ears',
    name: 'Cat Ears',
    source: { uri: 'https://via.placeholder.com/200x200/FFA500/FFFFFF?text=🐱' },
    anchor: 'forehead-chin',
    widthFactor: 1.3,
    heightFactor: 1.1,
    verticalOffset: -0.35,
    horizontalOffset: 0,
  },
  {
    id: 'glasses',
    name: 'Glasses',
    source: { uri: 'https://via.placeholder.com/200x80/4A90D9/FFFFFF?text=👓' },
    anchor: 'eyes',
    widthFactor: 1.2,
    heightFactor: 0.35,
    verticalOffset: 0,
    horizontalOffset: 0,
  },
  {
    id: 'heart-frame',
    name: 'Heart Frame',
    source: { uri: 'https://via.placeholder.com/200x200/FF69B4/FFFFFF?text=❤️' },
    anchor: 'full-face',
    widthFactor: 1.5,
    heightFactor: 1.4,
    verticalOffset: 0,
    horizontalOffset: 0,
  },
  {
    id: 'pig-nose',
    name: 'Pig Nose',
    source: { uri: 'https://via.placeholder.com/80x60/FFB6C1/FFFFFF?text=🐷' },
    anchor: 'nose-mouth',
    widthFactor: 0.4,
    heightFactor: 0.25,
    verticalOffset: 0.1,
    horizontalOffset: 0,
  },
  {
    id: 'dog-ears',
    name: 'Dog Ears',
    source: { uri: 'https://via.placeholder.com/200x200/8B4513/FFFFFF?text=🐶' },
    anchor: 'forehead-chin',
    widthFactor: 1.4,
    heightFactor: 1.2,
    verticalOffset: -0.3,
    horizontalOffset: 0,
  },
  {
    id: 'clown-nose',
    name: 'Clown Nose',
    source: { uri: 'https://via.placeholder.com/60x60/FF0000/FFFFFF?text=🤡' },
    anchor: 'nose-mouth',
    widthFactor: 0.3,
    heightFactor: 0.2,
    verticalOffset: 0.05,
    horizontalOffset: 0,
  },
  {
    id: 'mustache',
    name: 'Mustache',
    source: { uri: 'https://via.placeholder.com/120x40/2F1B14/FFFFFF?text=🥸' },
    anchor: 'nose-mouth',
    widthFactor: 0.7,
    heightFactor: 0.2,
    verticalOffset: 0.15,
    horizontalOffset: 0,
  },
  {
    id: 'halo',
    name: 'Halo',
    source: { uri: 'https://via.placeholder.com/200x60/FFD700/FFFFFF?text=😇' },
    anchor: 'forehead-chin',
    widthFactor: 1.2,
    heightFactor: 0.3,
    verticalOffset: -0.5,
    horizontalOffset: 0,
  },
  {
    id: 'crown',
    name: 'Crown',
    source: { uri: 'https://via.placeholder.com/200x120/FFD700/000000?text=👑' },
    anchor: 'forehead-chin',
    widthFactor: 1.3,
    heightFactor: 0.5,
    verticalOffset: -0.45,
    horizontalOffset: 0,
  },
  {
    id: 'devil-horns',
    name: 'Devil Horns',
    source: { uri: 'https://via.placeholder.com/200x200/FF0000/FFFFFF?text=😈' },
    anchor: 'forehead-chin',
    widthFactor: 1.4,
    heightFactor: 1.2,
    verticalOffset: -0.35,
    horizontalOffset: 0,
  },
];

/**
 * Calculate mask position based on face landmarks.
 * Returns position and size for rendering the mask overlay.
 */
export function calculateMaskPosition(
  mask: ARMask,
  face: NativeDetectedFace,
  containerWidth: number,
  containerHeight: number
): {
  left: number;
  top: number;
  width: number;
  height: number;
  rotation: number;
} {
  const { bounds } = face;
  
  // Face position in container pixels
  const faceLeft = bounds.x * containerWidth;
  const faceTop = bounds.y * containerHeight;
  const faceWidth = bounds.width * containerWidth;
  const faceHeight = bounds.height * containerHeight;
  
  // Base mask size relative to face
  let maskWidth = faceWidth * mask.widthFactor;
  let maskHeight = faceHeight * mask.heightFactor;
  
  // Adjust position based on anchor point
  let centerX = faceLeft + faceWidth / 2;
  let centerY = faceTop + faceHeight / 2;
  
  switch (mask.anchor) {
    case 'eyes':
      // Position at eye level
      if (face.leftEye && face.rightEye) {
        centerX = ((face.leftEye.x + face.rightEye.x) / 2) * containerWidth;
        centerY = ((face.leftEye.y + face.rightEye.y) / 2) * containerHeight;
      } else {
        centerY = faceTop + faceHeight * 0.35; // Approximate eye level
      }
      break;
      
    case 'forehead-chin':
      // Position above forehead
      centerY = faceTop + faceHeight * mask.verticalOffset;
      break;
      
    case 'nose-mouth':
      // Position at nose/mouth level
      if (face.noseBase) {
        centerY = face.noseBase.y * containerHeight;
      } else {
        centerY = faceTop + faceHeight * 0.6;
      }
      break;
      
    case 'full-face':
      // Center on face
      break;
  }
  
  // Apply offsets
  centerX += mask.horizontalOffset * faceWidth;
  centerY += mask.verticalOffset * faceHeight;
  
  // Calculate final position (top-left corner)
  const left = centerX - maskWidth / 2;
  const top = centerY - maskHeight / 2;
  
  return {
    left,
    top,
    width: maskWidth,
    height: maskHeight,
    rotation: mask.rotation ?? 0,
  };
}