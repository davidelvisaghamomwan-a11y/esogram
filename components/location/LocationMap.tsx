/**
 * Map pieces for the location screens.
 *
 * On a phone or Expo Go the full map tries `react-native-maps`. On web and when
 * the native module is absent it falls back to a drawn map: a light #EFEFEF
 * field, quiet street lines and red pins at the same relative points. The
 * fallback keeps the screen useful in the web preview, where no native map can
 * draw.
 *
 * The preview is 200 px high, as in the design, and the pin drops with a small
 * spring. A pin is 24 px red with a white border.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Location } from '@/lib/mockLocations';

/** Pin projection around a centre point: 0.01 degree is about 1.1 km. */
export function projectPin(
  point: { lat: number; lng: number },
  centre: { lat: number; lng: number },
  index: number
) {
  const span = 0.12;
  const left = 0.5 + (point.lng - centre.lng) / span;
  const top = 0.5 - (point.lat - centre.lat) / span;
  // Nearby demo pins with the same city centre fan out, so they never overlap.
  const fan = index * 0.09;
  return {
    left: `${Math.min(0.9, Math.max(0.1, left + (left === 0.5 ? fan : 0))) * 100}%` as `${number}%`,
    top: `${Math.min(0.88, Math.max(0.12, top + (top === 0.5 ? fan : 0))) * 100}%` as `${number}%`,
  };
}

export function LocationPin({
  size = 24,
  onPress,
  label,
}: {
  size?: number;
  onPress?: () => void;
  label?: string;
}) {
  const scale = useRef(new Animated.Value(0.4)).current;
  const lift = useRef(new Animated.Value(-18)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(scale, { toValue: 1, friction: 4, tension: 170, useNativeDriver: true }),
      Animated.spring(lift, { toValue: 0, friction: 5, tension: 160, useNativeDriver: true }),
    ]).start();
  }, [lift, scale]);

  return (
    <Animated.View style={{ transform: [{ translateY: lift }, { scale }] }}>
      <Pressable
        onPress={onPress}
        disabled={!onPress}
        hitSlop={8}
        accessibilityRole={onPress ? 'button' : undefined}
        accessibilityLabel={label ?? 'Map pin'}
        style={[
          styles.pin,
          { width: size, height: size, borderRadius: size / 2, borderWidth: size > 24 ? 2 : 1.5 },
        ]}>
        <Ionicons name="location" size={size * 0.55} color="#FFFFFF" />
      </Pressable>
    </Animated.View>
  );
}

/** 200 px map card. Tap opens the full map route, not Google Maps. */
export function LocationMapPreview({
  location,
  onPress,
}: {
  location: Location;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={styles.preview}
      accessibilityRole="button"
      accessibilityLabel={`Open map for ${location.name}`}>
      <MapStreets />
      <View style={styles.previewPin}>
        <LocationPin size={28} />
      </View>
      <View style={styles.badge}>
        <Ionicons name="map-outline" size={12} color="#FFFFFF" />
        <Text style={styles.badgeText}>Open map</Text>
      </View>
    </Pressable>
  );
}

function MapStreets() {
  return (
    <>
      {[0.2, 0.42, 0.64, 0.86].map((top) => (
        <View key={`h-${top}`} style={[styles.streetH, { top: `${top * 100}%` }]} />
      ))}
      {[0.16, 0.38, 0.6, 0.82].map((left) => (
        <View key={`v-${left}`} style={[styles.streetV, { left: `${left * 100}%` }]} />
      ))}
      <View style={styles.park} />
      <View style={styles.water} />
    </>
  );
}

/** Full-screen drawn map with one main pin and tappable nearby pins. */
export function LocationMapCanvas({
  location,
  nearby,
  onPressPin,
}: {
  location: Location;
  nearby: Location[];
  onPressPin: (location: Location) => void;
}) {
  return (
    <View style={styles.canvas}>
      <MapStreets />
      <View style={[styles.mainPin, { left: '50%', top: '48%' }]}>
        <LocationPin size={32} />
        <View style={styles.mainPinLabel}>
          <Text style={styles.mainPinText} numberOfLines={1}>
            {location.name}
          </Text>
        </View>
      </View>
      {nearby.map((item, index) => (
        <View key={item.id} style={[styles.nearbyPin, projectPin(item, location, index + 1)]}>
          <LocationPin size={22} label={`Open ${item.name}`} onPress={() => onPressPin(item)} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  preview: {
    height: 200,
    backgroundColor: '#EFEFEF',
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
  },
  canvas: { flex: 1, backgroundColor: '#EFEFEF', overflow: 'hidden' },
  streetH: { position: 'absolute', left: 0, right: 0, height: 7, backgroundColor: '#FFFFFF' },
  streetV: { position: 'absolute', top: 0, bottom: 0, width: 7, backgroundColor: '#FFFFFF' },
  park: { position: 'absolute', right: '8%', top: '12%', width: '26%', height: '22%', backgroundColor: '#DDEBDD' },
  water: { position: 'absolute', left: '-10%', bottom: '-12%', width: '46%', height: '32%', backgroundColor: '#DCE8F2', transform: [{ rotate: '-12deg' }] },
  previewPin: { position: 'absolute' },
  pin: {
    backgroundColor: '#FF3040',
    alignItems: 'center',
    justifyContent: 'center',
    borderColor: '#FFFFFF',
    shadowColor: '#000000',
    shadowOpacity: 0.2,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
  badge: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(0,0,0,0.72)',
    borderRadius: 12,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  badgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  mainPin: { position: 'absolute', alignItems: 'center', transform: [{ translateX: -16 }, { translateY: -20 }] },
  mainPinLabel: {
    marginTop: 4,
    maxWidth: 150,
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#DBDBDB',
  },
  mainPinText: { fontSize: 12, fontWeight: '700', color: '#000000' },
  nearbyPin: { position: 'absolute', transform: [{ translateX: -11 }, { translateY: -14 }] },
});
