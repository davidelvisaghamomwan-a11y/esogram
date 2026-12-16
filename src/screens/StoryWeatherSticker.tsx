/**
 * Esogram STORY — WEATHER STICKER Page (new design, MAIN).
 *
 *   ┌──────────────────────────────────┐
 *   │ X     Weather Sticker       (?)  │
 *   │       Add to your story          │
 *   ├──────────────────────────────────┤
 *   │  ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐    │
 *   │  │        (camera)          │    │  EMPTY user photo placeholder
 *   │  │ USER PHOTO WILL GO HERE  │    │  + SKY BLUE #38BDF8 weather sticker:
 *   │  │         - EMPTY -        │    │    white sun, white "22°C",
 *   │  │ ┌──────────────────────┐ │    │    white "Sunny" + city
 *   │  │ │ ☀  22°C              │ │    │
 *   │  │ │    Sunny Naples      │ │    │
 *   │  │ └──────────────────────┘ │    │
 *   │  └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘    │
 *   │ ┌──────────────────────────────┐ │
 *   │ │ 📍 Naples Italy          >   │ │  location row, SKY BLUE pin
 *   │ │ Style                        │ │
 *   │ │ [Sunny] [Cloudy] [Rainy]     │ │  sunny selected sky blue
 *   │ │ [          Done            ] │ │  SKY BLUE #38BDF8, white text
 *   │ └──────────────────────────────┘ │
 *   └──────────────────────────────────┘
 *
 * No photo is hardcoded: the top box is empty unless the user's own photo URI
 * is passed. The screen asks for location permission and uses the phone GPS to
 * find the current city, then calls the OpenWeather API for temp + condition.
 * Tap the location row to change the city. Tap a style pill to change the
 * look. Done saves
 * weatherSticker = { city, temp, condition, x: 0.5, y: 0.4, style } to the
 * shared sticker draft and returns to the Story Editor. X cancels. Viewers see
 * the static weather picked here; it does not update live.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { addStoryStickerDraft } from '../navigation/storyStickerDraft';
import { fonts2026 } from '../theme/fonts2026';
import {
  fetchWeatherByCity,
  isWeatherConfigured,
  WeatherError,
  type WeatherCondition,
} from '../../lib/weather';

const WHITE = '#FFFFFF';
const BLACK = '#111111';
const MUTED = '#6B7280';
const SKY_BLUE = '#38BDF8';
const BLUE = '#2196F3';
const PLACEHOLDER_BG = '#F3F4F6';
const PLACEHOLDER_BORDER = '#C4C9D0';
const INPUT_BORDER = '#E5E7EB';

type WeatherStyle = WeatherCondition;

const STYLE_OPTIONS: { key: WeatherStyle; label: string }[] = [
  { key: 'sunny', label: 'Sunny' },
  { key: 'cloudy', label: 'Cloudy' },
  { key: 'rainy', label: 'Rainy' },
];

const CONDITION_LABEL: Record<WeatherStyle, string> = {
  sunny: 'Sunny',
  cloudy: 'Cloudy',
  rainy: 'Rainy',
};

function uid() {
  return `wx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

/** Gray cloud with blue rain drops. */
function RainIcon({ size }: { size: number }) {
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name="cloud" size={size * 0.82} color="#9CA3AF" style={{ marginTop: -size * 0.14 }} />
      <View style={{ flexDirection: 'row', gap: size * 0.1, marginTop: -size * 0.12 }}>
        {[0, 1, 2].map((index) => (
          <View
            key={index}
            style={{
              width: Math.max(2, size * 0.08),
              height: size * 0.24,
              borderRadius: 2,
              backgroundColor: BLUE,
              transform: [{ rotate: '18deg' }],
            }}
          />
        ))}
      </View>
    </View>
  );
}

function WeatherIcon({ style, size, color }: { style: WeatherStyle; size: number; color: string }) {
  if (style === 'sunny') return <Ionicons name="sunny" size={size} color={color} />;
  if (style === 'cloudy') return <Ionicons name="cloud" size={size} color="#9CA3AF" />;
  return <RainIcon size={size} />;
}

export default function StoryWeatherSticker() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ photoUri?: string }>();
  const userSelectedPhoto = typeof params.photoUri === 'string' && params.photoUri ? params.photoUri : null;

  const [city, setCity] = useState('Naples');
  const [country, setCountry] = useState('Italy');
  const [temp, setTemp] = useState<number | null>(null);
  const [condition, setCondition] = useState<WeatherCondition>('sunny');
  const [style, setStyle] = useState<WeatherStyle>('sunny');
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  const [cityOpen, setCityOpen] = useState(false);
  const [cityInput, setCityInput] = useState('');
  const [cityBusy, setCityBusy] = useState(false);
  const [cityError, setCityError] = useState<string | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const loadCity = useCallback(async (query: string, fallbackCountry?: string) => {
    setLoading(true);
    setNotice(null);
    try {
      const result = await fetchWeatherByCity(query);
      if (!mounted.current) return;
      setCity(result.city);
      setCountry(result.country || fallbackCountry || '');
      setTemp(result.temp);
      setCondition(result.condition);
      setStyle(result.condition);
    } catch (error) {
      if (!mounted.current) return;
      setTemp(null);
      const message =
        error instanceof WeatherError
          ? error.message
          : isWeatherConfigured()
            ? 'Weather is unavailable right now.'
            : 'Weather is unavailable right now.';
      setNotice(message);
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, []);

  // Step 1 + 3: ask for location permission, use the phone GPS city, then
  // call OpenWeather. If permission is denied or GPS fails, use Naples.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let cityQuery = 'Naples';
      let fallbackCountry = 'Italy';
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status === 'granted') {
          const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
          const places = await Location.reverseGeocodeAsync({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
          });
          const place = places[0];
          const foundCity = place?.city || place?.subregion || place?.region || place?.district;
          if (foundCity) {
            cityQuery = foundCity;
            fallbackCountry = place?.country ?? '';
          }
        }
      } catch {
        // Keep the default city when GPS or geocoding is not available.
      }
      if (!cancelled) await loadCity(cityQuery, fallbackCountry);
    })();
    return () => {
      cancelled = true;
    };
  }, [loadCity]);

  const previewTemp = temp === null ? '--°C' : `${temp}°C`;
  const previewCondition = CONDITION_LABEL[style];
  const previewCity = city.trim() || 'Naples';
  const isSunny = style === 'sunny';
  const mainTextColor = isSunny ? WHITE : BLACK;

  const openCityPicker = () => {
    setCityInput(city ? `${city}` : '');
    setCityError(null);
    setCityOpen(true);
  };

  const searchCity = async () => {
    const query = cityInput.trim();
    if (!query) {
      setCityError('Enter a city name.');
      return;
    }
    setCityBusy(true);
    setCityError(null);
    try {
      const result = await fetchWeatherByCity(query);
      setCity(result.city);
      setCountry(result.country);
      setTemp(result.temp);
      setCondition(result.condition);
      setStyle(result.condition);
      setNotice(null);
      setCityOpen(false);
    } catch (error) {
      setCityError(error instanceof WeatherError ? error.message : 'Weather is unavailable right now.');
    } finally {
      setCityBusy(false);
    }
  };

  const onClose = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/story/stickers' as never);
  };

  const onDone = () => {
    addStoryStickerDraft({
      id: uid(),
      type: 'weather',
      emoji: style === 'sunny' ? '☀️' : style === 'rainy' ? '🌧️' : '☁️',
      label: `${previewTemp} ${previewCondition} ${previewCity}`.trim(),
      x: 0.5,
      y: 0.4,
      scale: 1,
      style,
      city: previewCity,
      temp: temp ?? 0,
      condition: style,
    });
    if (router.canGoBack()) router.back();
    else router.replace('/story/editor' as never);
  };

  const locationLine = useMemo(() => {
    if (country) return `${city} ${country}`;
    return city || 'Naples Italy';
  }, [city, country]);

  return (
    <KeyboardAvoidingView
      style={[styles.root, { paddingTop: insets.top }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {/* Top bar: X, Weather Sticker / subtitle, help */}
      <View style={styles.topBar}>
        <Pressable
          style={styles.topBtn}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close without adding weather sticker">
          <Ionicons name="close" size={28} color={BLACK} />
        </Pressable>
        <View style={styles.titleWrap}>
          <Text style={styles.topTitle}>Weather Sticker</Text>
          <Text style={styles.topSub}>Add to your story</Text>
        </View>
        <View style={styles.topBtn}>
          <Ionicons name="help-circle-outline" size={26} color={BLACK} />
        </View>
      </View>

      {/* Top: empty user photo placeholder + sky blue weather sticker */}
      <View style={styles.photoArea}>
        <View style={styles.photoBox}>
          {userSelectedPhoto ? (
            <Image source={{ uri: userSelectedPhoto }} style={styles.userPhoto} resizeMode="cover" />
          ) : (
            <View style={styles.emptyPhoto} pointerEvents="none">
              <Ionicons name="camera-outline" size={54} color="#AEB4BD" />
              <Text style={styles.emptyPhotoText}>{'USER PHOTO\nWILL GO HERE - EMPTY'}</Text>
              <Text style={styles.emptyPhotoSub}>Your photo preview</Text>
            </View>
          )}

          <View style={styles.stickerWrap} pointerEvents="none">
            <View
              style={[
                styles.stickerCard,
                isSunny ? styles.stickerSunny : styles.stickerLight,
              ]}>
              <WeatherIcon style={style} size={54} color={mainTextColor} />
              <View style={styles.stickerTextCol}>
                <Text style={[styles.stickerTemp, { color: mainTextColor }]} numberOfLines={1}>
                  {loading && temp === null ? '...' : previewTemp}
                </Text>
                <Text style={[styles.stickerCondition, { color: mainTextColor }]} numberOfLines={1}>
                  {previewCondition}
                </Text>
                <Text
                  style={[styles.stickerCity, { color: isSunny ? WHITE : MUTED }]}
                  numberOfLines={1}>
                  {previewCity}
                </Text>
              </View>
            </View>
            {notice ? (
              <View style={styles.noticePill}>
                <Text style={styles.noticeText}>{notice}</Text>
              </View>
            ) : null}
          </View>
        </View>
      </View>

      {/* Bottom sheet: location row, style pills, Done */}
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 12 }]}>
        <View style={styles.handle} />

        <Pressable
          style={styles.locationRow}
          onPress={openCityPicker}
          accessibilityRole="button"
          accessibilityLabel={`Location, ${locationLine}. Tap to change city`}>
          <Ionicons name="location" size={24} color={SKY_BLUE} />
          <Text style={styles.locationText} numberOfLines={1}>
            {city || 'Naples'} <Text style={styles.locationCountry}>{country}</Text>
          </Text>
          <Ionicons name="chevron-forward" size={20} color={MUTED} />
        </Pressable>

        <Text style={styles.styleHeading}>Style</Text>
        <Text style={styles.styleSub}>Choose a weather look</Text>
        <View style={styles.styleRow}>
          {STYLE_OPTIONS.map((option) => {
            const active = style === option.key;
            return (
              <Pressable
                key={option.key}
                style={[
                  styles.stylePill,
                  active ? styles.stylePillActive : null,
                ]}
                onPress={() => setStyle(option.key)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={option.label}>
                <WeatherIcon
                  style={option.key}
                  size={22}
                  color={option.key === 'sunny' ? WHITE : '#111111'}
                />
                <Text style={[styles.stylePillText, active ? styles.stylePillTextActive : null]}>
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Pressable
          style={styles.doneButton}
          onPress={onDone}
          accessibilityRole="button"
          accessibilityLabel="Done, add weather sticker">
          <Text style={styles.doneButtonText}>Done</Text>
        </Pressable>
      </View>

      {/* Change city modal */}
      <Modal visible={cityOpen} transparent animationType="slide" statusBarTranslucent onRequestClose={() => setCityOpen(false)}>
        <View style={styles.modalRoot}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setCityOpen(false)} accessibilityLabel="Close city picker" />
          <View style={styles.modalPanel}>
            <View style={styles.modalHead}>
              <Pressable onPress={() => setCityOpen(false)} style={styles.modalClose} accessibilityRole="button" accessibilityLabel="Close city picker">
                <Ionicons name="close" size={24} color={BLACK} />
              </Pressable>
              <Text style={styles.modalTitle}>Change city</Text>
              <View style={styles.modalClose} />
            </View>
            <View style={styles.cityInputWrap}>
              <Ionicons name="location" size={20} color={SKY_BLUE} />
              <TextInput
                value={cityInput}
                onChangeText={setCityInput}
                placeholder="Enter city, e.g. Naples"
                placeholderTextColor={MUTED}
                style={styles.cityInput}
                autoCapitalize="words"
                autoCorrect={false}
                returnKeyType="search"
                onSubmitEditing={() => void searchCity()}
                accessibilityLabel="City name"
              />
            </View>
            {cityError ? <Text style={styles.errorText}>{cityError}</Text> : null}
            {!isWeatherConfigured() ? (
              <Text style={styles.hintText}>
                Set EXPO_PUBLIC_OPENWEATHER_API_KEY to load live weather.
              </Text>
            ) : null}
            <Pressable
              style={[styles.confirmButton, cityBusy ? styles.busy : null]}
              onPress={() => void searchCity()}
              disabled={cityBusy}
              accessibilityRole="button"
              accessibilityLabel="Search weather for this city">
              {cityBusy ? (
                <ActivityIndicator color={WHITE} />
              ) : (
                <Text style={styles.confirmButtonText}>Search</Text>
              )}
            </Pressable>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: WHITE },
  topBar: {
    height: 58,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
  },
  topBtn: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  titleWrap: { alignItems: 'center' },
  topTitle: { color: BLACK, fontSize: 19, fontFamily: fonts2026.sansBold },
  topSub: { color: MUTED, fontSize: 12, marginTop: 1, fontFamily: fonts2026.sans },
  photoArea: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 12 },
  photoBox: {
    height: 300,
    borderRadius: 20,
    backgroundColor: PLACEHOLDER_BG,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: PLACEHOLDER_BORDER,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  userPhoto: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  emptyPhoto: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 20,
    marginTop: -104,
  },
  emptyPhotoText: {
    color: '#9CA3AF',
    fontSize: 14,
    lineHeight: 18,
    textAlign: 'center',
    letterSpacing: 0.3,
    fontFamily: fonts2026.sansMedium,
  },
  emptyPhotoSub: { color: '#B3B8C0', fontSize: 12, fontFamily: fonts2026.sans },
  stickerWrap: {
    position: 'absolute',
    bottom: 24,
    width: '76%',
    alignItems: 'center',
    gap: 6,
  },
  stickerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 16,
    shadowColor: '#000000',
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 5,
    maxWidth: '100%',
  },
  stickerSunny: { backgroundColor: SKY_BLUE },
  stickerLight: { backgroundColor: WHITE, borderWidth: 1, borderColor: INPUT_BORDER },
  stickerTextCol: { flexShrink: 1 },
  stickerTemp: { fontSize: 30, fontFamily: fonts2026.sansBold },
  stickerCondition: { fontSize: 15, marginTop: 1, fontFamily: fonts2026.sansMedium },
  stickerCity: { fontSize: 13, fontFamily: fonts2026.sans },
  noticePill: {
    backgroundColor: 'rgba(17,17,17,0.72)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  noticeText: { color: WHITE, fontSize: 11, textAlign: 'center', fontFamily: fonts2026.sans },
  sheet: {
    flex: 1,
    backgroundColor: WHITE,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 16,
    paddingTop: 8,
    shadowColor: '#000000',
    shadowOpacity: 0.1,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: -4 },
    elevation: 10,
  },
  handle: {
    alignSelf: 'center',
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#D1D5DB',
    marginBottom: 10,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 52,
    borderRadius: 14,
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 14,
  },
  locationText: { flex: 1, color: BLACK, fontSize: 17, fontFamily: fonts2026.sans },
  locationCountry: { color: MUTED, fontFamily: fonts2026.sans },
  styleHeading: { color: BLACK, fontSize: 17, marginTop: 16, fontFamily: fonts2026.sans },
  styleSub: { color: MUTED, fontSize: 13, marginTop: 2, marginBottom: 10, fontFamily: fonts2026.sans },
  styleRow: { flexDirection: 'row', gap: 8 },
  stylePill: {
    flex: 1,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: INPUT_BORDER,
    backgroundColor: WHITE,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 8,
  },
  stylePillActive: { backgroundColor: SKY_BLUE, borderColor: SKY_BLUE },
  stylePillText: { color: BLACK, fontSize: 15, fontFamily: fonts2026.sans },
  stylePillTextActive: { color: WHITE, fontFamily: fonts2026.sansMedium },
  doneButton: {
    height: 52,
    borderRadius: 26,
    backgroundColor: SKY_BLUE,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 18,
  },
  doneButtonText: { color: WHITE, fontSize: 18, fontFamily: fonts2026.sansBold },
  modalRoot: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' },
  modalPanel: {
    backgroundColor: WHITE,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 16,
    paddingBottom: 24,
  },
  modalHead: { flexDirection: 'row', alignItems: 'center', height: 56 },
  modalClose: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  modalTitle: { flex: 1, textAlign: 'center', color: BLACK, fontSize: 18, fontFamily: fonts2026.sansBold },
  cityInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: INPUT_BORDER,
    backgroundColor: WHITE,
    paddingHorizontal: 12,
  },
  cityInput: { flex: 1, color: BLACK, fontSize: 16, fontFamily: fonts2026.sans, paddingVertical: 0 },
  errorText: { color: '#EF4444', fontSize: 13, marginTop: 8, fontFamily: fonts2026.sans },
  hintText: { color: MUTED, fontSize: 12, marginTop: 8, fontFamily: fonts2026.sans },
  confirmButton: {
    height: 50,
    borderRadius: 12,
    backgroundColor: SKY_BLUE,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 14,
  },
  confirmButtonText: { color: WHITE, fontSize: 17, fontFamily: fonts2026.sansSemiBold },
  busy: { opacity: 0.7 },
});
