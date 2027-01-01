/**
 * Light and dark theme tokens.
 *
 * The app theme comes only from the saved account setting. It never reads the
 * phone's light/dark setting. A device copy gives the first frame the saved
 * look, and the account copy from D1 keeps every phone in sync.
 *
 * Every screen and component takes colours from `useTheme()`. Do not put a hex
 * value in a screen: the two palettes below are the only colour source.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getNativeThemeMode, setNativeThemeMode } from '@esogram/theme';
import * as SystemUI from 'expo-system-ui';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { auth } from '@/lib/firebase';
import { useSettingsStore } from '@/store/settingsStore';

export type ThemeMode = 'light' | 'dark';

export type ThemeColors = {
  /** True when the dark palette is active. */
  isDark: boolean;
  /** Screen background. */
  background: string;
  /** Cards, sheets and secondary surfaces. */
  surface: string;
  /** Modals and anything that must sit above `surface`. */
  elevated: string;
  /** Hairline dividers and outlines. */
  border: string;
  /** Primary text and icons. */
  text: string;
  /** Secondary text, timestamps and captions. */
  textMuted: string;
  /** Links, buttons and the active tab. */
  accent: string;
  /** Pale accent fill: the highlighted first row of a suggestion list. */
  accentSoft: string;
  /** Tagging a person: the notice card and the pink-violet radio dot. */
  tagNotice: string;
  tagRadioFrom: string;
  tagRadioTo: string;
  tagRadioSelected: string;
  /** Location sticker: the pin, the card and its words. */
  locationPin: string;
  locationPill: string;
  locationText: string;
  /** Text on top of `accent`. */
  onAccent: string;
  /** Destructive actions (delete, errors). */
  danger: string;
  /** A second surface for a card inside a card, or a pressed row. */
  surfaceAlt: string;
  /** A stronger divider, for the edge of a focused field. */
  borderStrong: string;
  /** The ring around a focused field or button. */
  focus: string;
  /** Success text and icons (saved, sent, correct answer). */
  success: string;
  /** Pale success fill for a badge or a notice. */
  successSoft: string;
  /** Warning text and icons (needs credit, check this). */
  warning: string;
  /** Pale warning fill for a badge or a notice. */
  warningSoft: string;
  /** Message and sheet backdrop. */
  scrim: string;
  /** Loading placeholders. */
  skeleton: string;
  /** Text field background. */
  input: string;
  /** Full-screen photo and video canvas. */
  mediaBackground: string;
  /** Text and icons drawn on top of a photo, in both themes. */
  overlayText: string;
  /** Secondary text on top of a photo. */
  overlayMuted: string;
  /** Hairline on top of a photo. */
  overlayBorder: string;
  /** Card and pill surfaces on top of a photo. */
  overlaySurface: string;
  /** Soft badge fill on top of a photo. */
  overlayFill: string;
  /** Text field fill on top of a photo. */
  overlayScrim: string;
  /** Google brand blue, the same in both themes. */
  google: string;
  /** Google sign-in button: surface, outline and label, the same in both themes. */
  googleSurface: string;
  googleBorder: string;
  googleText: string;
  /** Facebook brand blue, the same in both themes. */
  facebook: string;
  giftAccent: string;
  giftSurface: string;
  giftText: string;
  giftSend: string;
  /** Top gifter badges in a live: first, second and third. */
  rankGold: string;
  rankSilver: string;
  rankBronze: string;
  heartAccent: string;
  replayBadge: string;
  guestBadge: string;
  /** DM: your own message bubble (Instagram blue). */
  dmOwnBubble: string;
  /** DM: text inside your own bubble. */
  dmOwnText: string;
  /** DM: the other person's bubble. */
  dmOtherBubble: string;
  /** DM: text inside the other person's bubble. */
  dmOtherText: string;
  /** DM: composer pill and secondary fills. */
  dmInput: string;
  /** DM: green presence dot. */
  dmOnline: string;
  /** DM: unread dot and selected check. */
  dmUnread: string;
  /** Close Friends: star, ring and badge. */
  closeFriend: string;
  /** Close Friends: soft green card background. */
  closeFriendBg: string;
  /** AI Studio accent (purple). */
  ai: string;
  /** AI Studio result and draft surface. */
  aiSurface: string;
  /** Second colour of the AI gradient, used on the sparkle badge. */
  aiGradientEnd: string;
  /** Watch Ads: the soft yellow balance card. */
  earnSurface: string;
  /** Watch Ads: text on the balance card. */
  earnText: string;
  /** Watch Ads: the daily check-in calendar icon. */
  earnCalendar: string;
  /** A dark label drawn on top of an ad photo or video, in both themes. */
  adBadge: string;
  /** Daily Check-in: the orange card and flame. */
  checkInOrange: string;
  /** Daily Check-in: the lighter end of the orange card. */
  checkInAmber: string;
  /** Daily Check-in: text on the orange card, in both themes. */
  checkInOnOrange: string;
  /** Daily Check-in: the today card and the streak pill. */
  checkInOrangeSoft: string;
  /** Daily Check-in: a claimed day card. */
  checkInGreen: string;
  /** Daily Check-in: text on a claimed day card. */
  checkInGreenText: string;
  /** Story poll sticker: the white card and the words on it. */
  pollCard: string;
  pollText: string;
  pollMuted: string;
  /** Story poll sticker: the green answer dot and its check. */
  pollYes: string;
  /** Story poll sticker: the bar of the answer nobody picked. */
  pollTrack: string;
  /** Story poll sticker: the result bar, purple to pink. */
  pollGradientStart: string;
  pollGradientEnd: string;
  /** APPSPEC §05 brand gradient: Pink to Orange to Purple. */
  gradientPink: string;
  gradientOrange: string;
  gradientPurple: string;
};

const LIGHT: ThemeColors = {
  isDark: false,
  background: '#FFFFFF',
  surface: '#FAFAFA',
  elevated: '#FFFFFF',
  border: '#DBDBDB',
  text: '#121212',
  textMuted: '#737373',
  accent: '#1877F2',
  accentSoft: '#E8F1FE',
  tagNotice: '#D8EAF8',
  tagRadioFrom: '#F429A3',
  tagRadioTo: '#A51DE8',
  tagRadioSelected: '#F7EBFA',
  locationPin: '#F05A98',
  locationPill: '#FFFFFF',
  locationText: '#121212',
  onAccent: '#FFFFFF',
  danger: '#ED4956',
  surfaceAlt: '#F2F2F2',
  borderStrong: '#B8B8B8',
  focus: '#1877F2',
  success: '#1A7F37',
  successSoft: '#E7F6EC',
  warning: '#B45309',
  warningSoft: '#FEF3C7',
  scrim: 'rgba(0, 0, 0, 0.45)',
  skeleton: '#EFEFEF',
  input: '#FAFAFA',
  mediaBackground: '#000000',
  overlayText: '#FFFFFF',
  overlayMuted: '#C7C7C7',
  overlayBorder: 'rgba(255, 255, 255, 0.22)',
  overlaySurface: 'rgba(15, 15, 15, 0.72)',
  overlayFill: 'rgba(255, 255, 255, 0.18)',
  overlayScrim: 'rgba(0, 0, 0, 0.28)',
  google: '#4285F4',
  googleSurface: '#FFFFFF',
  googleBorder: '#DADCE0',
  googleText: '#3C4043',
  facebook: '#385185',
  giftAccent: '#D69A00',
  giftSurface: '#7A4A00',
  giftText: '#FFE7A0',
  giftSend: '#FF2856',
  rankGold: '#D4A017',
  rankSilver: '#9AA0A6',
  rankBronze: '#A9713A',
  heartAccent: '#FF3040',
  replayBadge: '#737373',
  guestBadge: '#7C3AED',
  dmOwnBubble: '#0084FF',
  dmOwnText: '#FFFFFF',
  dmOtherBubble: '#EFEFEF',
  dmOtherText: '#000000',
  dmInput: '#EFEFEF',
  dmOnline: '#00D400',
  dmUnread: '#3797F0',
  closeFriend: '#00D400',
  closeFriendBg: '#E6FFE6',
  ai: '#7C3AED',
  aiSurface: '#F5F0FF',
  aiGradientEnd: '#EC4899',
  earnSurface: '#FFF7DE',
  earnText: '#5C4200',
  earnCalendar: '#F97316',
  adBadge: 'rgba(0, 0, 0, 0.62)',
  checkInOrange: '#F2A03D',
  checkInAmber: '#F8CE8B',
  checkInOnOrange: '#3B1E00',
  checkInOrangeSoft: '#FFE8CC',
  checkInGreen: '#E6F7E9',
  checkInGreenText: '#166534',
  pollCard: '#FFFFFF',
  pollText: '#111111',
  pollMuted: '#8E8E8E',
  pollYes: '#2ECC71',
  pollTrack: '#D9D9D9',
  pollGradientStart: '#7C3AED',
  pollGradientEnd: '#F472B6',
  gradientPink: '#E1306C',
  gradientOrange: '#F77737',
  gradientPurple: '#833AB4',
};

const DARK: ThemeColors = {
  isDark: true,
  background: '#000000',
  surface: '#121212',
  elevated: '#1E1E1E',
  border: '#262626',
  text: '#FFFFFF',
  textMuted: '#A8A8A8',
  accent: '#0095F6',
  accentSoft: '#12293F',
  tagNotice: '#153149',
  tagRadioFrom: '#F429A3',
  tagRadioTo: '#A75EFF',
  tagRadioSelected: '#321D38',
  locationPin: '#F05A98',
  locationPill: '#FFFFFF',
  locationText: '#121212',
  onAccent: '#FFFFFF',
  danger: '#FF453A',
  surfaceAlt: '#1A1A1A',
  borderStrong: '#3A3A3A',
  focus: '#4DA3FF',
  success: '#4ADE80',
  successSoft: 'rgba(34, 197, 94, 0.16)',
  warning: '#FBBF24',
  warningSoft: 'rgba(251, 191, 36, 0.16)',
  scrim: 'rgba(0, 0, 0, 0.65)',
  skeleton: '#1E1E1E',
  input: '#121212',
  mediaBackground: '#000000',
  overlayText: '#FFFFFF',
  overlayMuted: '#C7C7C7',
  overlayBorder: 'rgba(255, 255, 255, 0.22)',
  overlaySurface: 'rgba(15, 15, 15, 0.72)',
  overlayFill: 'rgba(255, 255, 255, 0.18)',
  overlayScrim: 'rgba(0, 0, 0, 0.28)',
  google: '#4285F4',
  googleSurface: '#FFFFFF',
  googleBorder: '#DADCE0',
  googleText: '#3C4043',
  facebook: '#5C7BAF',
  giftAccent: '#FFC107',
  giftSurface: '#5C3900',
  giftText: '#FFE7A0',
  giftSend: '#FF2856',
  rankGold: '#E0B341',
  rankSilver: '#B9BEC4',
  rankBronze: '#C08552',
  heartAccent: '#FF3040',
  replayBadge: '#737373',
  guestBadge: '#7C3AED',
  dmOwnBubble: '#0084FF',
  dmOwnText: '#FFFFFF',
  dmOtherBubble: '#262626',
  dmOtherText: '#FFFFFF',
  dmInput: '#262626',
  dmOnline: '#00D400',
  dmUnread: '#3797F0',
  closeFriend: '#00D400',
  closeFriendBg: 'rgba(0, 212, 0, 0.14)',
  ai: '#A78BFA',
  aiSurface: 'rgba(124, 58, 237, 0.16)',
  aiGradientEnd: '#F472B6',
  earnSurface: 'rgba(255, 193, 7, 0.16)',
  earnText: '#FFD98A',
  earnCalendar: '#FB923C',
  adBadge: 'rgba(0, 0, 0, 0.62)',
  checkInOrange: '#E8942B',
  checkInAmber: '#F4BC69',
  checkInOnOrange: '#2B1600',
  checkInOrangeSoft: 'rgba(245, 158, 11, 0.22)',
  checkInGreen: 'rgba(34, 197, 94, 0.16)',
  checkInGreenText: '#86EFAC',
  pollCard: '#FFFFFF',
  pollText: '#111111',
  pollMuted: '#8E8E8E',
  pollYes: '#2ECC71',
  pollTrack: '#D9D9D9',
  pollGradientStart: '#7C3AED',
  pollGradientEnd: '#F472B6',
  gradientPink: '#E1306C',
  gradientOrange: '#F77737',
  gradientPurple: '#B65BDD',
};

const STORAGE_KEY = 'esogram.themeMode';
const REMOTE_WAIT_MS = 2500;

type ThemeContextValue = ThemeColors & {
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
  palette: Record<ThemeMode, ThemeColors>;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'light' || value === 'dark';
}

function savedMode(value: unknown): ThemeMode | null {
  // Older builds could save "system". The phone setting is no longer used, so
  // that old choice becomes the default light theme.
  if (value === 'system') return 'light';
  return isThemeMode(value) ? value : null;
}

function wait(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  // The native store already holds the saved look. Use it on the first frame
  // so the app can draw at once without waiting for the account request.
  const [mode, setModeState] = useState<ThemeMode>(() => getNativeThemeMode());
  // A choice made in this session wins over a late restore for the same account.
  const pickedRef = useRef(false);
  const pickedModeRef = useRef<ThemeMode | null>(null);
  const accountRef = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    const cache = (next: ThemeMode) => {
      AsyncStorage.setItem(STORAGE_KEY, next).catch(() => {});
    };

    const applySavedTheme = () => {
      const settings = useSettingsStore.getState();
      const uid = auth?.currentUser?.uid ?? null;
      if (uid !== accountRef.current) {
        // Keep a pick made before the first account restore. A real account
        // change (logout or another login) starts with that account's theme.
        const firstAccount = accountRef.current === null && uid !== null;
        if (!firstAccount || !pickedRef.current) pickedRef.current = false;
        accountRef.current = uid;
      }
      if (pickedRef.current || settings.status !== 'ready') return;
      if (isThemeMode(settings.theme)) {
        setModeState(settings.theme);
        cache(settings.theme);
      }
    };
    const unsubscribe = useSettingsStore.subscribe(applySavedTheme);

    const load = async () => {
      // Use the last saved look for the first frame. Never read the phone theme.
      let cached: ThemeMode | null = null;
      try {
        cached = savedMode(await AsyncStorage.getItem(STORAGE_KEY));
      } catch {
        // A missing or broken cache uses the default light theme.
      }
      if (!active) return;
      if (cached && !pickedRef.current) setModeState(cached);

      // Wait for the account copy before drawing a signed-in screen so a new
      // phone opens with the theme saved in D1, not the default.
      try {
        await auth?.authStateReady();
      } catch {
        // Continue with the device copy if Firebase cannot restore a session.
      }
      if (!active) return;
      if (auth?.currentUser?.uid) {
        await Promise.race([useSettingsStore.getState().hydrate(), wait(REMOTE_WAIT_MS)]);
      }
      if (!active) return;
      const picked = pickedModeRef.current;
      if (picked) {
        // The user picked while the account copy was loading. Keep that pick
        // and write it to the account so it is not lost on the next launch.
        if (useSettingsStore.getState().theme !== picked) {
          useSettingsStore.getState().updateSetting('theme', picked);
        }
        setModeState(picked);
      } else {
        applySavedTheme();
      }
    };
    void load();
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const setMode = useCallback((next: ThemeMode) => {
    const normalized = savedMode(next) ?? 'light';
    pickedRef.current = true;
    pickedModeRef.current = normalized;
    setModeState(normalized);
    AsyncStorage.setItem(STORAGE_KEY, normalized).catch(() => {});
    // Save to the signed-in account in D1, so another phone and a later login
    // read the same choice.
    useSettingsStore.getState().updateSetting('theme', normalized);
  }, []);

  const colors = mode === 'dark' ? DARK : LIGHT;

  useEffect(() => {
    // Keep the native launch screen and root background in step with the saved theme.
    setNativeThemeMode(mode);
  }, [mode]);

  useEffect(() => {
    // Keep the native root background in step with the saved theme.
    void SystemUI.setBackgroundColorAsync(colors.background).catch(() => {});
  }, [colors.background]);

  const value = useMemo<ThemeContextValue>(
    () => ({ ...colors, mode, setMode, palette: { light: LIGHT, dark: DARK } }),
    [colors, mode, setMode]
  );

  // Draw immediately with the saved look. The account copy updates the theme
  // later without holding the first screen behind a launch curtain.
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/** The active palette plus the manual mode setter. */
export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext);
  if (!value) {
    // Screens mounted outside the provider (tests, a modal root) still get a
    // palette instead of a crash.
    return { ...LIGHT, mode: 'light', setMode: () => {}, palette: { light: LIGHT, dark: DARK } };
  }
  return value;
}

/** The immersive media editor uses the same dark chrome across account themes. */
export const editorChromeColors = {
  // TikTok-style palette: black canvas, dark surfaces, white text, pink and cyan accents.
  canvas: '#000000',
  surface: '#121212',
  surfaceRaised: '#2C2C2E',
  input: '#1C1C1E',
  accentCyan: '#25F4EE',
  /** TikTok post/Next action blue. */
  actionBlue: '#22BCFC',
  /** Dark sheet surface and raised row used by the music and filter sheets. */
  panel: '#1B1B1B',
  panelRaised: '#2C2C2C',
  panelMuted: '#8E8E8E',
  panelHandle: '#6B6B6B',
  /** Audio lane fill and dark label on the multi-track timeline. */
  audioLane: '#8E9CF2',
  audioLaneText: '#111A3A',
  subtle: '#A1A1AA',
  dock: '#161618',
  sheet: 'rgba(20, 20, 22, 0.94)',
  hairline: 'rgba(255,255,255,0.12)',
  handle: 'rgba(255,255,255,0.30)',
  control: '#272729',
  tool: 'rgba(20,20,22,0.60)',
  text: '#FFFFFF',
  muted: '#E5E7EB',
  onLight: '#171717',
  actionText: '#111111',
  iconShadow: 'rgba(0,0,0,0.55)',
  filterBlue: '#12D2FF',
  effectRange: '#2ECC71',
  filterPink: '#FF4CBA',
  filterYellow: '#FFD52F',
  effectGold: '#FFE55B',
  effectPink: '#FF62C5',
  effectBlue: '#72DFFF',
  iconOutline: '#222036',
  shareCard: '#F6F6F6',
  shareSecondary: '#616161',
  shareAvatarPlaceholder: '#555555',
  shareSent: '#EEEEEE',
  shareStoryRing: '#2BC9DA',
  primary: '#FE2C55',
} as const;

/** High-contrast effect icons and colors shared by their previews. */
export const editorEffectColors = {
  normal: '#FFFFFF',
  sparkle: '#D29AFF',
  glow: '#FF77BD',
  vintage: '#FFB35C',
  blur: '#70C8FF',
  neon: '#55F5DB',
  dreamy: '#F7A8FF',
  film: '#FFE278',
  sunset: '#FF9957',
  confetti: '#65F2CE',
  prism: '#72F4FF',
  aurora: '#9DFF92',
  auroraGradient: ['rgba(47,252,164,0.35)', 'rgba(21,28,162,0)', 'rgba(115,65,219,0.28)'] as const,
  auroraPreviewGradient: ['#008F6B', '#6235CA'] as const,
  prismGradient: ['rgba(0,223,255,0.42)', 'rgba(0,223,255,0)', 'rgba(255,45,165,0)', 'rgba(255,45,165,0.42)'] as const,
  prismPreviewGradient: ['#007D99', '#C01992'] as const,
  sunsetGradient: ['rgba(255,112,67,0.32)', 'rgba(255,193,79,0.12)', 'rgba(135,64,163,0.28)'] as const,
  sunsetPreviewGradient: ['#FF7043', '#A35EC0'] as const,
  confettiPreviewGradient: ['#04A987', '#8057D8'] as const,
  confettiColors: ['#FFDD57', '#FF6DA8', '#65F2CE', '#A98CFF'] as const,
} as const;

/** Vivid thumbnail colors for the camera effect picker and carousel. */
export const cameraEffectSwatches = {
  normal: ['#20262E', '#55616D'],
  sparkle: ['#5121AE', '#F343D6'],
  glow: ['#C51D76', '#FF8490'],
  vintage: ['#8E3C17', '#F6A13E'],
  blur: ['#1154BF', '#31CBE2'],
  neon: ['#4B1BB4', '#14D6B8'],
  dreamy: ['#6840CD', '#FF80B9'],
  film: ['#61401E', '#DDAA3D'],
  sunset: ['#B72E55', '#F99530'],
  confetti: ['#008B81', '#8A4CE1'],
  prism: ['#075DC7', '#EE36B9'],
  aurora: ['#087F72', '#7660DE'],
} as const;
