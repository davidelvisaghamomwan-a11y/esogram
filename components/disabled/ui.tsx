/**
 * Shared UI for the disabled-account screens.
 *
 * The design brief fixes a white page and grey illustration, so these tokens
 * stay local to this flow instead of the app theme. The blue is the action
 * colour; red is only for warnings and destructive actions.
 */
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatDisabledDate } from '@/data/mockDisabled';

export const DISABLED = {
  background: '#FFFFFF',
  text: '#000000',
  secondary: '#737373',
  muted: '#8E8E8E',
  red: '#FF3040',
  redBg: '#FFF0F0',
  blue: '#0095F6',
  secondaryBg: '#EFEFEF',
  border: '#DBDBDB',
  greyBg: '#F2F2F2',
  yellow: '#B7791F',
  yellowBg: '#FFF8E1',
  green: '#1DB954',
  greenBg: '#F0FFF4',
};

export function DisabledPage({
  children,
  scroll = true,
  centered = false,
  contentContainerStyle,
  footer,
}: {
  children: ReactNode;
  scroll?: boolean;
  centered?: boolean;
  contentContainerStyle?: StyleProp<ViewStyle>;
  footer?: ReactNode;
}) {
  const fade = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(fade, {
      toValue: 1,
      duration: 240,
      useNativeDriver: true,
    }).start();
  }, [fade]);

  return (
    <SafeAreaView style={styles.page} edges={['top', 'bottom']}>
      <StatusBar style="dark" backgroundColor={DISABLED.background} />
      <Animated.View style={[styles.flex, { opacity: fade }]}>
        {scroll ? (
          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[
              styles.content,
              centered && styles.centered,
              contentContainerStyle,
            ]}>
            {children}
            {footer}
          </ScrollView>
        ) : (
          <View style={[styles.flex, contentContainerStyle]}>
            {children}
            {footer}
          </View>
        )}
      </Animated.View>
    </SafeAreaView>
  );
}

export function DisabledHeader({
  onBack,
  backFallback = '/account/disabled',
  right,
  title,
}: {
  onBack?: () => void;
  backFallback?: string;
  right?: ReactNode;
  title?: string;
}) {
  const back = () => {
    if (onBack) {
      onBack();
      return;
    }
    if (router.canGoBack()) router.back();
    else router.replace(backFallback as never);
  };

  return (
    <View style={styles.header}>
      {onBack !== undefined || title ? (
        <Pressable
          onPress={back}
          style={styles.headerButton}
          accessibilityRole="button"
          accessibilityLabel="Go back">
          <Ionicons name="chevron-back" size={26} color={DISABLED.text} />
        </Pressable>
      ) : (
        <View style={styles.headerButton} />
      )}
      <Text style={styles.headerTitle} numberOfLines={1}>
        {title ?? ''}
      </Text>
      <View style={styles.headerRight}>{right}</View>
    </View>
  );
}

export function WarningIllustration({ size = 120 }: { size?: number }) {
  const scale = useRef(new Animated.Value(0.86)).current;

  useEffect(() => {
    Animated.spring(scale, {
      toValue: 1,
      friction: 5,
      tension: 90,
      useNativeDriver: true,
    }).start();
  }, [scale]);

  return (
    <Animated.View style={{ transform: [{ scale }], width: size, height: size }}>
      <View
        style={[
          styles.illustration,
          { width: size, height: size, borderRadius: size / 2 },
        ]}>
        <Ionicons name="lock-closed" size={Math.round(size * 0.42)} color={DISABLED.muted} />
      </View>
      <View
        style={[
          styles.warningBadge,
          {
            width: Math.round(size * 0.36),
            height: Math.round(size * 0.36),
            borderRadius: size * 0.18,
          },
        ]}>
        <Ionicons name="alert" size={Math.round(size * 0.2)} color="#FFFFFF" />
      </View>
    </Animated.View>
  );
}

export function PageTitle({ children }: { children: ReactNode }) {
  return <Text style={styles.title}>{children}</Text>;
}

export function BodyText({ children }: { children: ReactNode }) {
  return <Text style={styles.body}>{children}</Text>;
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return <Text style={styles.sectionLabel}>{children}</Text>;
}

export function InfoCard({ rows }: { rows: { label: string; value: string }[] }) {
  return (
    <View style={styles.card}>
      {rows.map((row, index) => (
        <View
          key={row.label}
          style={[styles.infoRow, index < rows.length - 1 && styles.infoRowBorder]}>
          <Text style={styles.infoLabel}>{row.label}</Text>
          <Text style={styles.infoValue}>{row.value}</Text>
        </View>
      ))}
    </View>
  );
}

export function useCountdownMs(target: string | null): number {
  const [left, setLeft] = useState(() =>
    target ? Math.max(0, new Date(target).getTime() - Date.now()) : 0
  );

  useEffect(() => {
    if (!target) {
      setLeft(0);
      return;
    }
    const tick = () => setLeft(Math.max(0, new Date(target).getTime() - Date.now()));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [target]);

  return left;
}

export function CountdownCard({
  target,
  caption,
  value,
}: {
  target: string;
  caption: string;
  value: string;
}) {
  return (
    <View style={styles.countdown}>
      <Ionicons name="timer-outline" size={21} color={DISABLED.red} />
      <View style={styles.flex}>
        <Text style={styles.countdownCaption}>{caption}</Text>
        <Text style={styles.countdownValue}>{value}</Text>
        <Text style={styles.countdownDate}>Until {formatDisabledDate(target)}</Text>
      </View>
    </View>
  );
}

export function ActionButton({
  label,
  onPress,
  variant = 'primary',
  disabled,
  loading,
  icon,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  disabled?: boolean;
  loading?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
}) {
  const background =
    variant === 'primary'
      ? DISABLED.blue
      : variant === 'secondary'
        ? DISABLED.secondaryBg
        : variant === 'danger'
          ? DISABLED.redBg
          : 'transparent';
  const color =
    variant === 'primary'
      ? '#FFFFFF'
      : variant === 'danger'
        ? DISABLED.red
        : DISABLED.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(disabled || loading), busy: Boolean(loading) }}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: background },
        variant === 'ghost' && styles.ghostButton,
        (disabled || loading) && styles.buttonDisabled,
        pressed && !disabled && !loading && styles.buttonPressed,
      ]}>
      {icon ? <Ionicons name={icon} size={19} color={color} /> : null}
      <Text style={[styles.buttonText, { color }]}>{loading ? 'Please wait…' : label}</Text>
    </Pressable>
  );
}

export function TextLink({
  label,
  onPress,
  color = DISABLED.blue,
}: {
  label: string;
  onPress: () => void;
  color?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="link"
      accessibilityLabel={label}
      style={styles.textLink}>
      <Text style={[styles.textLinkText, { color }]}>{label}</Text>
    </Pressable>
  );
}

export function StatusPill({
  label,
  tone,
}: {
  label: string;
  tone: 'pending' | 'approved' | 'rejected' | 'none';
}) {
  const colors =
    tone === 'approved'
      ? { background: DISABLED.greenBg, text: DISABLED.green }
      : tone === 'rejected'
        ? { background: DISABLED.redBg, text: DISABLED.red }
        : tone === 'pending'
          ? { background: DISABLED.yellowBg, text: DISABLED.yellow }
          : { background: DISABLED.secondaryBg, text: DISABLED.secondary };
  return (
    <View style={[styles.pill, { backgroundColor: colors.background }]}>
      <View style={[styles.pillDot, { backgroundColor: colors.text }]} />
      <Text style={[styles.pillText, { color: colors.text }]}>{label}</Text>
    </View>
  );
}

export function InlineNotice({
  children,
  tone = 'error',
}: {
  children: ReactNode;
  tone?: 'error' | 'info' | 'success';
}) {
  const colors =
    tone === 'success'
      ? { background: DISABLED.greenBg, text: DISABLED.green }
      : tone === 'info'
        ? { background: '#F2F7FC', text: DISABLED.blue }
        : { background: DISABLED.redBg, text: DISABLED.red };
  return (
    <View style={[styles.notice, { backgroundColor: colors.background }]}>
      <Ionicons
        name={tone === 'success' ? 'checkmark-circle' : tone === 'info' ? 'information-circle' : 'alert-circle'}
        size={18}
        color={colors.text}
      />
      <Text style={[styles.noticeText, { color: colors.text }]}>{children}</Text>
    </View>
  );
}

export function EmptyState({
  icon,
  title,
  body,
  action,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}>
        <Ionicons name={icon} size={34} color={DISABLED.muted} />
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyBody}>{body}</Text>
      {action ? <View style={styles.emptyAction}>{action}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  page: { flex: 1, backgroundColor: DISABLED.background },
  content: {
    paddingHorizontal: 24,
    paddingTop: 8,
    paddingBottom: 36,
    gap: 16,
  },
  centered: { alignItems: 'center' },
  header: {
    width: '100%',
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    backgroundColor: DISABLED.background,
  },
  headerButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    color: DISABLED.text,
    fontSize: 15,
    fontWeight: '600',
  },
  headerRight: { minWidth: 48, alignItems: 'flex-end', justifyContent: 'center' },
  illustration: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: DISABLED.greyBg,
  },
  warningBadge: {
    position: 'absolute',
    right: -4,
    bottom: 4,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: DISABLED.red,
    borderWidth: 3,
    borderColor: DISABLED.background,
  },
  title: {
    width: '100%',
    color: DISABLED.text,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700',
    textAlign: 'center',
  },
  body: {
    width: '100%',
    color: DISABLED.secondary,
    fontSize: 15,
    lineHeight: 21,
    textAlign: 'center',
  },
  sectionLabel: {
    color: DISABLED.text,
    fontSize: 13,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    alignSelf: 'flex-start',
  },
  card: {
    width: '100%',
    borderWidth: 1,
    borderColor: DISABLED.border,
    borderRadius: 12,
    backgroundColor: DISABLED.background,
    overflow: 'hidden',
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  infoRowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: DISABLED.border },
  infoLabel: { color: DISABLED.secondary, fontSize: 13, flexShrink: 0 },
  infoValue: {
    color: DISABLED.text,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '700',
    textAlign: 'right',
    flex: 1,
  },
  countdown: {
    width: '100%',
    flexDirection: 'row',
    gap: 12,
    alignItems: 'flex-start',
    backgroundColor: DISABLED.redBg,
    borderRadius: 12,
    padding: 14,
  },
  countdownCaption: { color: DISABLED.red, fontSize: 12, fontWeight: '700' },
  countdownValue: {
    color: DISABLED.red,
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '700',
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  countdownDate: { color: DISABLED.secondary, fontSize: 11, marginTop: 3 },
  button: {
    width: '100%',
    minHeight: 48,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
  },
  ghostButton: { backgroundColor: 'transparent' },
  buttonDisabled: { opacity: 0.45 },
  buttonPressed: { opacity: 0.8 },
  buttonText: { fontSize: 16, fontWeight: '700' },
  textLink: { minHeight: 32, alignItems: 'center', justifyContent: 'center' },
  textLinkText: { fontSize: 14, fontWeight: '700' },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  pillDot: { width: 6, height: 6, borderRadius: 3 },
  pillText: { fontSize: 12, fontWeight: '700' },
  notice: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderRadius: 10,
    padding: 12,
  },
  noticeText: { flex: 1, fontSize: 12, lineHeight: 17, fontWeight: '500' },
  empty: { alignItems: 'center', paddingVertical: 42, paddingHorizontal: 20 },
  emptyIcon: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: DISABLED.greyBg,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyTitle: { color: DISABLED.text, fontSize: 19, fontWeight: '700', textAlign: 'center' },
  emptyBody: {
    color: DISABLED.secondary,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginTop: 6,
  },
  emptyAction: { width: '100%', marginTop: 18 },
});
