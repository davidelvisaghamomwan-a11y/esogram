/**
 * Web map. A browser has no native map view here, so draw the same pins on the
 * #EFEFEF map canvas. The screen behavior (main pin, nearby pins, bottom sheet)
 * is identical to the phone.
 */
import { LocationMapCanvas } from './LocationMap';
import type { Location } from '@/lib/mockLocations';

export function NativeLocationMap({
  location,
  nearby,
  onPressPin,
}: {
  location: Location;
  nearby: Location[];
  onPressPin: (location: Location) => void;
}) {
  return <LocationMapCanvas location={location} nearby={nearby} onPressPin={onPressPin} />;
}
