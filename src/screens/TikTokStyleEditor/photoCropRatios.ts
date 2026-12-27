/** Photo crop shapes shared by the crop screen and the editor frame map. */
export type PhotoRatio = 'original' | 'freeform' | '3:4' | '1:1' | '4:5' | '9:16' | '16:9';
export type FixedPhotoRatio = Exclude<PhotoRatio, 'original' | 'freeform'>;

/** Width / height for each fixed crop shape. */
export const RATIO_VALUES: Record<FixedPhotoRatio, number> = {
  '3:4': 3 / 4,
  '1:1': 1,
  '4:5': 4 / 5,
  '9:16': 9 / 16,
  '16:9': 16 / 9,
};

/** Mockup order first (Original, 1:1, 4:5, 9:16, 16:9), then the extra existing shapes. */
export const CROP_RATIO_OPTIONS: { id: PhotoRatio; label: string }[] = [
  { id: 'original', label: 'Original' },
  { id: 'freeform', label: 'Freeform' },
  { id: '3:4', label: '3:4' },
  { id: '1:1', label: '1:1' },
  { id: '4:5', label: '4:5' },
  { id: '9:16', label: '9:16' },
  { id: '16:9', label: '16:9' },
];

/** A 90 degree turn swaps width and height. */
export function rotatedCropRatio(mode: FixedPhotoRatio): number {
  return 1 / RATIO_VALUES[mode];
}

/** Small outline icon size for each fixed ratio. */
export function cropRatioIconSize(id: FixedPhotoRatio): { width: number; height: number } {
  if (id === '1:1') return { width: 26, height: 26 };
  if (id === '3:4') return { width: 21, height: 28 };
  if (id === '4:5') return { width: 22.4, height: 28 };
  if (id === '9:16') return { width: 16, height: 28 };
  return { width: 28, height: 16 };
}
