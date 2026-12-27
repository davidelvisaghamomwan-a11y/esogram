import type { FilterName, InitialOnlineFilter } from '@/src/types/create';

export type PickerCameraOnlineFilter = {
  filter: { id: string; name: string; licence: { name: string; attribution: string } };
  lutText: string;
};

export type PickerCameraCaptureEdits = {
  initialFilter?: FilterName;
  initialFilterIntensity?: number;
  initialOnlineFilter?: InitialOnlineFilter;
  initialEffectId?: string;
  initialEffectStrength?: number;
};

/** Camera edits that travel with a picker photo or video into the shared editor. */
export function pickerCameraCaptureEdits({
  filter,
  filterIntensity,
  onlineFilter,
  effectId,
}: {
  filter: FilterName;
  filterIntensity: number;
  onlineFilter?: PickerCameraOnlineFilter | null;
  effectId?: string | null;
}): PickerCameraCaptureEdits {
  const captureFilter = filter === 'Normal' ? undefined : filter;
  const captureEffectId = effectId && effectId !== 'normal' ? effectId : undefined;
  return {
    initialFilter: captureFilter,
    initialFilterIntensity: captureFilter || onlineFilter ? filterIntensity : undefined,
    initialOnlineFilter: onlineFilter ? {
      id: onlineFilter.filter.id,
      name: onlineFilter.filter.name,
      lutText: onlineFilter.lutText,
      licence: onlineFilter.filter.licence.name,
      attribution: onlineFilter.filter.licence.attribution,
    } : undefined,
    initialEffectId: captureEffectId,
    initialEffectStrength: captureEffectId ? 100 : undefined,
  };
}
