import { Ionicons } from '@expo/vector-icons';
import * as Font from 'expo-font';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState, type ComponentProps, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EsogramLogo } from '@/components/EsogramLogo';
import { LanguageMenu } from '@/components/LanguageMenu';
import { useLayout } from '@/lib/layout';
import { useTheme } from '@/lib/theme';

const HERO = require('@/assets/images/auth-hero.jpg');
const GOOGLE_G = require('@/assets/images/google-g.png');

// The script face for the hero greeting is the same one the editor uses.
const SCRIPT_FONT = 'AuthScript';
const SCRIPT_ASSET = require('@/assets/fonts/editor/GreatVibes-Regular.ttf');

type AuthHeroLayoutProps = {
  title?: string;
  subtitle?: string;
  /** Draw the hero title in the script face ("Welcome back"). */
  scriptTitle?: boolean;
  compactHero?: boolean;
  onBack?: () => void;
  children: ReactNode;
  footer?: ReactNode;
};

/**
 * Shared photo-header shell for the login and sign-up screens.
 * A warm photo fills the top; a rounded sheet carries the form below it.
 */
export function AuthHeroLayout({
  title,
  subtitle,
  scriptTitle = false,
  compactHero = false,
  onBack,
  children,
  footer,
}: AuthHeroLayoutProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height, gutter, safeBottom } = useLayout();
  const [scriptReady, setScriptReady] = useState(() => Font.isLoaded(SCRIPT_FONT));
  const frameWidth = Math.min(width, 520);
  const heroHeight = compactHero
    ? Math.max(210, Math.min(280, height * 0.32))
    : Math.max(280, Math.min(400, height * 0.48));
  // The e mark is the first letter, so it stands taller than the rest of the word.
  const logoFont = Math.round(Math.min(40, Math.max(30, frameWidth * 0.103)));
  const logoMark = Math.round(logoFont * 1.9);
  // The greeting stays smaller than the wordmark, so the logo leads.
  const scriptSize = Math.round(Math.min(34, Math.max(24, frameWidth * 0.08)));

  useEffect(() => {
    let alive = true;
    Font.loadAsync({ [SCRIPT_FONT]: SCRIPT_ASSET })
      .then(() => { if (alive) setScriptReady(true); })
      .catch(() => {
        // Keep the bold fallback rather than blocking the screen.
      });
    return () => { alive = false; };
  }, []);

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        bounces={false}>
        <View style={[styles.frame, { backgroundColor: theme.background }]}>
          <View style={[styles.hero, { height: heroHeight }]}>
            {/* On web the Image keeps its natural size with absolute fill; set
                width and height here so the photo stays inside the hero. */}
            <Image source={HERO} style={styles.heroImage} resizeMode="cover" />
            <LinearGradient
              pointerEvents="none"
              colors={[theme.scrim, 'transparent']}
              locations={[0, 1]}
              style={styles.topShade}
            />
            <LinearGradient
              pointerEvents="none"
              colors={['transparent', theme.scrim]}
              locations={[0.2, 1]}
              style={StyleSheet.absoluteFill}
            />

            <View style={[styles.topBar, { top: insets.top + 8, paddingHorizontal: gutter }]}>
              {onBack ? (
                <Pressable
                  onPress={onBack}
                  accessibilityRole="button"
                  accessibilityLabel="Back"
                  style={({ pressed }) => [
                    styles.topButton,
                    { backgroundColor: theme.overlayFill, opacity: pressed ? 0.75 : 1 },
                  ]}>
                  <Ionicons name="arrow-back" size={22} color={theme.overlayText} />
                </Pressable>
              ) : (
                <View style={styles.topButton} />
              )}
              <View style={[styles.langPill, { backgroundColor: theme.overlayFill }]}>
                <LanguageMenu tone="light" />
              </View>
            </View>

            <View style={[styles.heroContent, { paddingHorizontal: gutter }]}>
              <EsogramLogo tone="light" markWidth={logoMark} fontSize={logoFont} baseline />
              {title ? (
                <Text
                  style={[
                    styles.heroTitle,
                    scriptTitle && scriptReady
                      ? { fontFamily: SCRIPT_FONT, fontWeight: '400', fontSize: scriptSize, lineHeight: scriptSize * 1.2 }
                      : null,
                    {
                      color: theme.overlayText,
                      textShadowColor: theme.overlayScrim,
                    },
                  ]}>
                  {title}
                </Text>
              ) : null}
              {subtitle ? (
                <Text style={[styles.heroSubtitle, { color: theme.overlayText }]}>{subtitle}</Text>
              ) : null}
            </View>
          </View>

          <View
            style={[
              styles.sheet,
              {
                backgroundColor: theme.background,
                shadowColor: theme.mediaBackground,
                paddingHorizontal: gutter,
                paddingBottom: 18 + safeBottom,
              },
            ]}>
            {children}
            {footer ? <View style={styles.footer}>{footer}</View> : null}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

type AuthFieldProps = TextInputProps & {
  icon?: ComponentProps<typeof Ionicons>['name'];
  right?: ReactNode;
  containerStyle?: StyleProp<ViewStyle>;
};

/** Rounded pill input with a soft leading icon. */
export function AuthField({
  icon,
  right,
  containerStyle,
  style,
  onFocus,
  onBlur,
  ...inputProps
}: AuthFieldProps) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);

  return (
    <View
      style={[
        styles.field,
        {
          backgroundColor: focused ? theme.background : theme.input,
          borderColor: focused ? theme.focus : theme.border,
        },
        containerStyle,
      ]}>
      {icon ? <Ionicons name={icon} size={19} color={theme.textMuted} /> : null}
      <TextInput
        {...inputProps}
        onFocus={(event) => {
          setFocused(true);
          onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          onBlur?.(event);
        }}
        placeholderTextColor={theme.textMuted}
        style={[styles.fieldInput, { color: theme.text }, style]}
      />
      {right}
    </View>
  );
}

/** "OR" line between the password sign-in and the Google button. */
export function AuthOrDivider({ label }: { label: string }) {
  const theme = useTheme();

  return (
    <View style={styles.orRow}>
      <View style={[styles.orLine, { backgroundColor: theme.border }]} />
      <Text style={[styles.orText, { color: theme.textMuted }]}>{label}</Text>
      <View style={[styles.orLine, { backgroundColor: theme.border }]} />
    </View>
  );
}

/** The standard Google sign-in button: white pill, outline and the four-colour G. */
export function AuthGoogleButton({
  label,
  onPress,
  disabled = false,
  busy = false,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  accessibilityLabel?: string;
}) {
  const theme = useTheme();
  const off = disabled || busy;

  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: off, busy }}
      style={({ pressed }) => [
        styles.googleButton,
        {
          backgroundColor: theme.googleSurface,
          borderColor: theme.googleBorder,
          shadowColor: theme.scrim,
          opacity: disabled ? 0.55 : pressed ? 0.86 : 1,
        },
      ]}>
      {busy ? (
        <ActivityIndicator color={theme.google} />
      ) : (
        <>
          <Image source={GOOGLE_G} style={styles.googleMark} resizeMode="contain" />
          <Text style={[styles.googleLabel, { color: theme.googleText }]}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}

/** Pink-to-orange gradient call to action. */
export function AuthPrimaryButton({
  label,
  onPress,
  busy = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  busy?: boolean;
  disabled?: boolean;
}) {
  const theme = useTheme();
  const off = busy || disabled;

  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: off, busy }}
      style={({ pressed }) => [
        styles.primaryTap,
        { opacity: disabled ? 0.55 : pressed ? 0.9 : 1 },
      ]}>
      <LinearGradient
        colors={[theme.gradientPink, theme.gradientOrange]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={[styles.primaryButton, { shadowColor: theme.gradientPink }]}>
        {busy ? (
          <ActivityIndicator color={theme.onAccent} />
        ) : (
          <Text style={[styles.primaryLabel, { color: theme.onAccent }]}>{label}</Text>
        )}
      </LinearGradient>
    </Pressable>
  );
}

/** Outlined pill for Google, biometrics and other secondary actions. */
export function AuthSocialButton({
  label,
  onPress,
  disabled = false,
  busy = false,
  icon,
  activityColor,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  icon?: ReactNode;
  activityColor?: string;
  accessibilityLabel?: string;
}) {
  const theme = useTheme();
  const off = disabled || busy;

  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: off, busy }}
      style={({ pressed }) => [
        styles.socialButton,
        {
          backgroundColor: theme.elevated,
          borderColor: theme.border,
          opacity: disabled ? 0.55 : pressed ? 0.86 : 1,
        },
      ]}>
      {busy ? (
        <ActivityIndicator color={activityColor ?? theme.text} />
      ) : (
        <>
          {icon}
          <Text style={[styles.socialLabel, { color: theme.text }]}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { flex: 1 },
  scrollContent: { flexGrow: 1, alignItems: 'center' },
  frame: { width: '100%', maxWidth: 520, flexGrow: 1 },
  hero: { width: '100%', overflow: 'hidden' },
  heroImage: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  topShade: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 130,
  },
  topBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  langPill: {
    minWidth: 46,
    height: 42,
    borderRadius: 21,
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  heroContent: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingBottom: 48,
    gap: 4,
  },
  heroTitle: {
    fontSize: 25,
    fontWeight: '800',
    letterSpacing: -0.4,
    textAlign: 'center',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 8,
  },
  orRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 20,
    marginBottom: 16,
  },
  orLine: {
    flex: 1,
    height: 1,
  },
  orText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
  },
  googleButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 11,
    minHeight: 52,
    borderWidth: 1,
    borderRadius: 26,
    paddingHorizontal: 16,
    shadowOpacity: 0.08,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  googleMark: {
    width: 20,
    height: 20,
  },
  googleLabel: {
    fontSize: 15,
    fontWeight: '500',
  },
  heroSubtitle: {
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
    opacity: 0.92,
  },
  sheet: {
    marginTop: -28,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    paddingTop: 24,
    flexGrow: 1,
    shadowOpacity: 0.12,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: -4 },
    elevation: 10,
  },
  footer: {
    marginTop: 18,
    paddingTop: 6,
    alignItems: 'center',
  },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 52,
    borderWidth: 1,
    borderRadius: 26,
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  fieldInput: {
    flex: 1,
    alignSelf: 'stretch',
    paddingVertical: 14,
    fontSize: 15,
  },
  primaryTap: {
    width: '100%',
    marginTop: 8,
  },
  primaryButton: {
    minHeight: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    shadowOpacity: 0.28,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 5,
  },
  primaryLabel: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  socialButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    minHeight: 52,
    borderWidth: 1,
    borderRadius: 26,
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  socialLabel: {
    fontSize: 15,
    fontWeight: '600',
  },
});
