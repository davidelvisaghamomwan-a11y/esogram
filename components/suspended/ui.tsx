/**
 * Shared UI for the suspended and restricted account screens.
 *
 * The design is fixed to Instagram's light account-recovery look: white page,
 * black title, grey body, red suspension, yellow restriction and blue action.
 * The tokens stay local so a theme change cannot turn the warning page dark.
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
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  countdownClock,
  formatStatusDate,
  type AppealStatus,
  type Violation,
  type ViolationAction,
} from '@/data/mockSuspended';

export const SUSPENDED = {
  background: '#FFFFFF',
  text: '#000000',
  secondary: '#737373',
  muted: '#8E8E8E',
  red: '#FF3040',
  redBg: '#FFF0F0',
  yellow: '#FFC107',
  yellowText: '#8A6200',
  yellowBg: '#FFF8E1',
  blue: '#0095F6',
  secondaryBg: '#EFEFEF',
  border: '#DBDBDB',
  green: '#1A7F37',
  greenBg: '#F0FFF4',
  toast: '#262626',
} as const;

export function SuspendedPage({
  children,
  footer,
  scroll = true,
  contentContainerStyle,
}: {
  children: ReactNode;
  footer?: ReactNode;
  scroll?: boolean;
  contentContainerStyle?: StyleProp<ViewStyle>;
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
      <StatusBar style="dark" backgroundColor={SUSPENDED.background} />
      <Animated.View style={[styles.flex, { opacity: fade }]}>
        {scroll ? (
          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[styles.content, contentContainerStyle]}>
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

export function SuspendedHeader({
  title,
  onBack,
  right,
  backFallback = '/account/suspended',
}: {
  title?: string;
  onBack?: () => void;
  right?: ReactNode;
  backFallback?: string;
}) {
  const goBack = () => {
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
          onPress={goBack}
          style={styles.headerButton}
          accessibilityRole="button"
          accessibilityLabel="Go back">
          <Ionicons name="chevron-back" size={26} color={SUSPENDED.text} />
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
  const scale = useRef(new Animated.Value(0.85)).current;

  useEffect(() => {
    Animated.spring(scale, {
      toValue: 1,
      friction: 5,
      tension: 90,
      useNativeDriver: true,
    }).start();
  }, [scale]);

  return (
    <Animated.View
      style={[
        styles.illustration,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          transform: [{ scale }],
        },
      ]}>
      <View style={[styles.illustrationInner, { width: size * 0.68, height: size * 0.68, borderRadius: size * 0.34 }]}>
        <Ionicons name="warning" size={Math.round(size * 0.36)} color={SUSPENDED.red} />
      </View>
      <View style={styles.illustrationBadge}>
        <Ionicons name="close" size={14} color="#FFFFFF" />
      </View>
    </Animated.View>
  );
}

export function SuspendedTitle({ children }: { children: ReactNode }) {
  return <Text style={styles.title}>{children}</Text>;
}

export function BodyText({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[styles.body, style]}>{children}</Text>;
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <Text style={styles.sectionTitle}>{children}</Text>;
}

export function InfoCard({ rows }: { rows: { label: string; value: string }[] }) {
  return (
    <View style={styles.card}>
      {rows.map((row, index) => (
        <View
          key={`${row.label}-${index}`}
          style={[styles.infoRow, index < rows.length - 1 && styles.infoRowBorder]}>
          <Text style={styles.infoLabel}>{row.label}</Text>
          <Text style={styles.infoValue}>{row.value}</Text>
        </View>
      ))}
    </View>
  );
}

export function useCountdownMs(target: string | null | undefined): number {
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
  label,
  red = true,
}: {
  target: string;
  label: string;
  red?: boolean;
}) {
  const left = useCountdownMs(target);
  return (
    <View style={[styles.countdown, { backgroundColor: red ? SUSPENDED.redBg : SUSPENDED.yellowBg }]}>
      <Ionicons name="timer-outline" size={22} color={red ? SUSPENDED.red : SUSPENDED.yellowText} />
      <View style={styles.flex}>
        <Text style={[styles.countdownLabel, { color: red ? SUSPENDED.red : SUSPENDED.yellowText }]}>
          {label}
        </Text>
        <Text style={[styles.countdownValue, { color: red ? SUSPENDED.red : SUSPENDED.yellowText }]}>
          {countdownClock(left)}
        </Text>
        <Text style={styles.countdownDate}>Until {formatStatusDate(target)}</Text>
      </View>
    </View>
  );
}

export function SuspendedButton({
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
      ? SUSPENDED.blue
      : variant === 'secondary'
        ? SUSPENDED.secondaryBg
        : variant === 'danger'
          ? SUSPENDED.redBg
          : 'transparent';
  const color =
    variant === 'primary'
      ? '#FFFFFF'
      : variant === 'danger'
        ? SUSPENDED.red
        : SUSPENDED.text;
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
        variant === 'ghost' && styles.buttonGhost,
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
  color = SUSPENDED.blue,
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
  tone: AppealStatus | 'restricted' | 'suspended';
}) {
  const colors =
    tone === 'approved'
      ? { background: SUSPENDED.greenBg, text: SUSPENDED.green }
      : tone === 'rejected' || tone === 'suspended'
        ? { background: SUSPENDED.redBg, text: SUSPENDED.red }
        : tone === 'pending' || tone === 'restricted'
          ? { background: SUSPENDED.yellowBg, text: SUSPENDED.yellowText }
          : { background: SUSPENDED.secondaryBg, text: SUSPENDED.secondary };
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
  tone?: 'error' | 'info' | 'success' | 'warning';
}) {
  const colors =
    tone === 'success'
      ? { background: SUSPENDED.greenBg, text: SUSPENDED.green, icon: 'checkmark-circle' as const }
      : tone === 'info'
        ? { background: '#F2F7FC', text: SUSPENDED.blue, icon: 'information-circle' as const }
        : tone === 'warning'
          ? { background: SUSPENDED.yellowBg, text: SUSPENDED.yellowText, icon: 'warning' as const }
          : { background: SUSPENDED.redBg, text: SUSPENDED.red, icon: 'alert-circle' as const };
  return (
    <View style={[styles.notice, { backgroundColor: colors.background }]}>
      <Ionicons name={colors.icon} size={18} color={colors.text} />
      <Text style={[styles.noticeText, { color: colors.text }]}>{children}</Text>
    </View>
  );
}

export function BlockedActionsList({
  blocked,
  canViewHelp = true,
}: {
  blocked: { key: string; label: string }[];
  canViewHelp?: boolean;
}) {
  return (
    <View style={styles.card}>
      {blocked.map((item, index) => (
        <View
          key={item.key}
          style={[styles.actionRow, index < blocked.length - 1 && styles.actionRowBorder]}>
          <Ionicons name="close-circle" size={19} color={SUSPENDED.red} />
          <Text style={styles.actionText}>{item.label}</Text>
          <Text style={styles.actionStatusBlocked}>Blocked</Text>
        </View>
      ))}
      {canViewHelp ? (
        <View style={[styles.actionRow, styles.actionRowBorder]}>
          <Ionicons name="checkmark-circle" size={19} color={SUSPENDED.green} />
          <Text style={styles.actionText}>View Help Center</Text>
          <Text style={styles.actionStatusAllowed}>Allowed</Text>
        </View>
      ) : null}
    </View>
  );
}

export function RestrictedActionsList({
  actions,
}: {
  actions: { key: string; label: string; icon: string; allowed: boolean; detail: string }[];
}) {
  return (
    <View style={styles.card}>
      {actions.map((item, index) => (
        <View
          key={item.key}
          style={[styles.restrictedRow, index < actions.length - 1 && styles.actionRowBorder]}>
          <Ionicons
            name={item.icon as keyof typeof Ionicons.glyphMap}
            size={21}
            color={item.allowed ? SUSPENDED.green : SUSPENDED.red}
          />
          <View style={styles.flex}>
            <Text style={styles.actionText}>{item.label}</Text>
            <Text style={styles.actionDetail}>{item.detail}</Text>
          </View>
          <View
            style={[
              styles.statusBadge,
              { backgroundColor: item.allowed ? SUSPENDED.greenBg : SUSPENDED.redBg },
            ]}>
            <Text
              style={[
                styles.statusBadgeText,
                { color: item.allowed ? SUSPENDED.green : SUSPENDED.red },
              ]}>
              {item.allowed ? 'Allowed' : 'Blocked'}
            </Text>
          </View>
        </View>
      ))}
    </View>
  );
}

export function ViolationRow({
  violation,
  onPress,
}: {
  violation: Violation;
  onPress: () => void;
}) {
  const tone = violation.actionTaken;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${violation.reason}, ${tone}`}
      style={({ pressed }) => [
        styles.violationRow,
        { backgroundColor: pressed ? '#FAFAFA' : SUSPENDED.background },
      ]}>
      <View
        style={[
          styles.violationIcon,
          {
            backgroundColor:
              tone === 'warning'
                ? SUSPENDED.yellowBg
                : tone === 'restricted'
                  ? '#FFF4D6'
                  : SUSPENDED.redBg,
          },
        ]}>
        <Ionicons
          name={
            tone === 'warning'
              ? 'alert-circle-outline'
              : tone === 'restricted'
                ? 'time-outline'
                : 'ban-outline'
          }
          size={20}
          color={tone === 'suspended' ? SUSPENDED.red : SUSPENDED.yellowText}
        />
      </View>
      <View style={styles.flex}>
        <Text style={styles.violationReason} numberOfLines={1}>
          {violation.reason}
        </Text>
        <Text style={styles.violationMeta} numberOfLines={1}>
          {formatStatusDate(violation.date)} · {violationActionText(tone, violation.durationDays)}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={SUSPENDED.muted} />
    </Pressable>
  );
}

export function violationActionText(action: ViolationAction, days?: number): string {
  if (action === 'warning') return 'Warning';
  if (action === 'restricted') return `Restricted ${days ?? 3} days`;
  return `Suspended ${days ?? 7} days`;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  page: { flex: 1, backgroundColor: SUSPENDED.background },
  content: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    paddingHorizontal: 24,
    paddingTop: 8,
    paddingBottom: 40,
    gap: 16,
  },
  header: {
    width: '100%',
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    backgroundColor: SUSPENDED.background,
  },
  headerButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    color: SUSPENDED.text,
    fontSize: 15,
    fontWeight: '600',
  },
  headerRight: { minWidth: 48, alignItems: 'flex-end', justifyContent: 'center' },
  illustration: {
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: SUSPENDED.redBg,
  },
  illustrationInner: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  illustrationBadge: {
    position: 'absolute',
    right: 4,
    bottom: 6,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: SUSPENDED.red,
    borderWidth: 3,
    borderColor: SUSPENDED.background,
  },
  title: {
    width: '100%',
    color: SUSPENDED.text,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700',
    textAlign: 'center',
  },
  body: {
    width: '100%',
    color: SUSPENDED.secondary,
    fontSize: 15,
    lineHeight: 21,
    textAlign: 'center',
  },
  sectionTitle: {
    color: SUSPENDED.text,
    fontSize: 14,
    fontWeight: '700',
    marginTop: 4,
  },
  card: {
    width: '100%',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: SUSPENDED.border,
    borderRadius: 10,
    backgroundColor: SUSPENDED.background,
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
  infoRowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: SUSPENDED.border },
  infoLabel: { color: SUSPENDED.secondary, fontSize: 13, flexShrink: 0 },
  infoValue: {
    color: SUSPENDED.text,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '600',
    textAlign: 'right',
    flex: 1,
  },
  countdown: {
    width: '100%',
    flexDirection: 'row',
    gap: 12,
    alignItems: 'flex-start',
    borderRadius: 10,
    padding: 14,
  },
  countdownLabel: { fontSize: 12, fontWeight: '700' },
  countdownValue: {
    fontSize: 18,
    lineHeight: 23,
    fontWeight: '700',
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  countdownDate: { color: SUSPENDED.secondary, fontSize: 11, marginTop: 3 },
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
  buttonGhost: { backgroundColor: 'transparent' },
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
  actionRow: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
  },
  actionRowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: SUSPENDED.border },
  actionText: { flex: 1, color: SUSPENDED.text, fontSize: 14, fontWeight: '500' },
  actionDetail: { color: SUSPENDED.secondary, fontSize: 12, marginTop: 2 },
  actionStatusBlocked: { color: SUSPENDED.red, fontSize: 12, fontWeight: '700' },
  actionStatusAllowed: { color: SUSPENDED.green, fontSize: 12, fontWeight: '700' },
  restrictedRow: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
  },
  statusBadge: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4 },
  statusBadgeText: { fontSize: 11, fontWeight: '700' },
  violationRow: {
    minHeight: 62,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: SUSPENDED.border,
  },
  violationIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  violationReason: { color: SUSPENDED.text, fontSize: 14, fontWeight: '600' },
  violationMeta: { color: SUSPENDED.secondary, fontSize: 12, marginTop: 3 },
});
