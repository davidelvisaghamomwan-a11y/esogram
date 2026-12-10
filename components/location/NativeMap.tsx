/**
 * Native map (iOS + Android / Expo Go).
 *
 * Only this `.tsx` file imports `react-native-maps`. The web build uses
 * `NativeMap.web.tsx`, so Metro never pulls the native module into a browser
 * bundle. The map pins use the design red, and a nearby pin opens that place.
 */
import MapView, { Marker } from 'react-native-maps';
import { StyleSheet } from 'react-native';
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
  return (
    <MapView
      style={StyleSheet.absoluteFill}
      initialRegion={{
        latitude: location.lat || 6.455,
        longitude: location.lng || 3.3841,
        latitudeDelta: 0.08,
        longitudeDelta: 0.08,
      }}>
      <Marker
        coordinate={{ latitude: location.lat, longitude: location.lng }}
        title={location.name}
        description={location.address}
        pinColor="#FF3040"
      />
      {nearby.map((item) => (
        <Marker
          key={item.id}
          coordinate={{ latitude: item.lat, longitude: item.lng }}
          title={item.name}
          pinColor="#FF3040"
          onPress={() => onPressPin(item)}
        />
      ))}
    </MapView>
  );
}
