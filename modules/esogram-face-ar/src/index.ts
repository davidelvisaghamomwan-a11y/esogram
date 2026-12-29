import { requireOptionalNativeModule } from 'expo-modules-core';

export interface NativeFaceLandmark {
  x: number;
  y: number;
}

export interface NativeDetectedFace {
  bounds: { x: number; y: number; width: number; height: number };
  leftEye?: NativeFaceLandmark;
  rightEye?: NativeFaceLandmark;
  noseBase?: NativeFaceLandmark;
  mouthLeft?: NativeFaceLandmark;
  mouthRight?: NativeFaceLandmark;
  mouthBottom?: NativeFaceLandmark;
}

type FaceArNativeModule = {
  isAvailable(): boolean;
  detectFacesAsync(imageUri: string): Promise<NativeDetectedFace[]>;
};

const native = requireOptionalNativeModule<FaceArNativeModule>('EsogramFaceAr');

export function isNativeFaceArAvailable(): boolean {
  return Boolean(native?.isAvailable?.());
}

export async function detectNativeFaces(imageUri: string): Promise<NativeDetectedFace[]> {
  if (!native?.detectFacesAsync) return [];
  return native.detectFacesAsync(imageUri);
}
