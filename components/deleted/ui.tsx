/**
 * Full-screen UI kit for the deleted / deactivated pages.
 *
 * Design rules from the brief, kept in one file so every page matches:
 *   white background, black text, #737373 secondary, #DBDBDB illustration
 *   #FF3040 for Delete, #0095F6 primary, #000 secondary, #EFEFEF grey button
 *   title 22 bold centred, body 15 grey centred, countdown 16 bold
 *   illustration 120, horizontal padding 24, buttons 48 high, radius 8, gap 12
 *   page fade, floating illustration, live countdown, scale on tap
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { type ComponentProps, type ReactNode, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  type StyleProp,
  type ViewStyle,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import {
  countdownParts,
  type CountdownParts,
  type DeletedReasonOption,
} from '@/data/mockDeleted';

export const DELETED_COLORS = {
  background: '#FFFFFF',
  text: '#000000',
  secondary: '#737373',
  illustration: '#DBDBDB',
  illustrationBackground: '#F7F7F7',
  delete: '#FF3040',
  deleteSoft: '#FFF0F1',
  deleteBorder: '#FFD9DD',
  primary: '#0095F6',
  primaryPressed: '#007CCF',
  black: '#000000',
  grey: '#EFEFEF',
  greyPressed: '#E3E3E3',
  border: '#DBDBDB',
  input: '#FAFAFA',
  white: '#FFFFFF',
  green: '#1A7F37',
} as const;

export type DeletedButtonVariant = 'primary' | 'black' | 'grey' | 'red' | 'outline';

/** Page shell: fade in, white safe area, no tab bar, optional scroll. */
export function DeletedScreen({
  children,
  scroll = true,
  contentStyle,
}: {
  children: ReactNode;
  scroll?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
}) {
  const fade = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(fade, {
      toValue: 1,
      duration: 280,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [fade]);

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView
        style={styles.safe}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Animated.View style={[styles.safe, { opacity: fade }]}>
          {scroll ? (
            <ScrollView
              style={styles.safe}
              contentContainerStyle={[styles.page, contentStyle]}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}>
              {children}
            </ScrollView>
          ) : (
            <View style={[styles.page, styles.pageFill, contentStyle]}>{children}</View>
          )}
        </Animated.View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** Small top bar for the settings forms. The account pages have no back. */
export function DeletedHeader({
  title,
  onBack,
  right,
}: {
  title: string;
  onBack?: () => void;
  right?: ReactNode;
}) {
  return (
    <View style={styles.header}>
      <View style={styles.headerSide}>
        {onBack ? (
          <Pressable
            onPress={onBack}
            style={styles.headerButton}
            accessibilityRole="button"
            accessibilityLabel="Back"
            hitSlop={8}>
            <Ionicons name="chevron-back" size={26} color={DELETED_COLORS.text} />
          </Pressable>
        ) : null}
      </View>
      <Text style={styles.headerTitle} numberOfLines={1}>
        {title}
      </Text>
      <View style={[styles.headerSide, styles.headerRight]}>{right}</View>
    </View>
  );
}

/** Floating grey illustration: person + clock, or a bin for deletion. */
export function GoneIllustration({ kind = 'deactivated' }: { kind?: 'deactivated' | 'deleted' }) {
  const float = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(float, {
          toValue: 1,
          duration: 1700,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(float, {
          toValue: 0,
          duration: 1700,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [float]);

  const translateY = float.interpolate({ inputRange: [0, 1], outputRange: [0, -6] });

  return (
    <Animated.View
      style={[styles.illustrationWrap, { transform: [{ translateY }] }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants">
      <View style={styles.illustration}>
        <Ionicons
          name={kind === 'deleted' ? 'trash-outline' : 'person-circle-outline'}
          size={82}
          color={DELETED_COLORS.illustration}
        />
        <View style={styles.illustrationBadge}>
          <Ionicons
            name={kind === 'deleted' ? 'person-remove-outline' : 'time-outline'}
            size={18}
            color={DELETED_COLORS.secondary}
          />
        </View>
      </View>
    </Animated.View>
  );
}

export function DeletedTitle({
  children,
  tone = 'default',
}: {
  children: ReactNode;
  tone?: 'default' | 'red';
}) {
  return (
    <Text style={[styles.title, tone === 'red' && { color: DELETED_COLORS.delete }]}>{
      children
    }</Text>
  );
}

export function DeletedBody({ children }: { children: ReactNode }) {
  return <Text style={styles.body}>{children}</Text>;
}

/** A 1-second countdown that stops cleanly when the screen unmounts. */
export function useDeletedCountdown(target: string | null | undefined): CountdownParts {
  const [parts, setParts] = useState<CountdownParts>(() => countdownParts(target));
  useEffect(() => {
    setParts(countdownParts(target));
    if (!target) return;
    const timer = setInterval(() => {
      setParts(countdownParts(target));
    }, 1000);
    return () => clearInterval(timer);
  }, [target]);
  return parts;
}

export function CountdownCard({
  headline,
  detail,
  tone = 'red',
}: {
  headline: string;
  detail?: string;
  tone?: 'red' | 'black';
}) {
  return (
    <View
      style={styles.countdown}
      accessibilityRole="timer"
      accessibilityLabel={`${headline}${detail ? `. ${detail}` : ''}`}>
      <Text style={[styles.countdownHeadline, tone === 'red' && { color: DELETED_COLORS.delete }]}>
        {headline}
      </Text>
      {detail ? <Text style={styles.countdownDetail}>{detail}</Text> : null}
    </View>
  );
}

export function DeletedInfoCard({
  rows,
}: {
  rows: { label: string; value: string; tone?: 'default' | 'red' }[];
}) {
  return (
    <View style={styles.card}>
      {rows.map((row, index) => (
        <View
          key={row.label}
          style={[styles.infoRow, index < rows.length - 1 && styles.infoRowBorder]}>
          <Text style={styles.infoLabel}>{row.label}</Text>
          <Text
            style={[
              styles.infoValue,
              row.tone === 'red' && { color: DELETED_COLORS.delete },
            ]}>
            {row.value}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** The large action button. It scales to 0.97 while the finger is down. */
export function DeletedButton({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  busy = false,
  icon,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  variant?: DeletedButtonVariant;
  disabled?: boolean;
  busy?: boolean;
  icon?: ComponentProps<typeof Ionicons>['name'];
  accessibilityLabel?: string;
}) {
  const scale = useRef(new Animated.Value(1)).current;
  const colors: Record<DeletedButtonVariant, { background: string; text: string; border?: string }> = {
    primary: { background: DELETED_COLORS.primary, text: DELETED_COLORS.white },
    black: { background: DELETED_COLORS.black, text: DELETED_COLORS.white },
    grey: { background: DELETED_COLORS.grey, text: DELETED_COLORS.text },
    red: { background: DELETED_COLORS.delete, text: DELETED_COLORS.white },
    outline: {
      background: DELETED_COLORS.white,
      text: DELETED_COLORS.text,
      border: DELETED_COLORS.border,
    },
  };
  const tone = colors[variant];
  const off = disabled || busy;

  const press = (to: number) => {
    Animated.spring(scale, {
      toValue: to,
      useNativeDriver: true,
      speed: 40,
      bounciness: 3,
    }).start();
  };

  return (
    <Animated.View style={{ transform: [{ scale }], width: '100%' }}>
      <Pressable
        onPress={() => {
          if (off) return;
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
          onPress();
        }}
        onPressIn={() => !off && press(0.97)}
        onPressOut={() => press(1)}
        disabled={off}
        accessibilityRole="button"
        accessibilityState={{ disabled: off, busy }}
        accessibilityLabel={accessibilityLabel ?? label}
        style={({ pressed }) => [
          styles.button,
          {
            backgroundColor: pressed && !off ? tone.background : tone.background,
            borderColor: tone.border ?? tone.background,
            borderWidth: tone.border ? StyleSheet.hairlineWidth : 0,
            opacity: off ? 0.45 : 1,
          },
        ]}>
        {busy ? (
          <ActivityIndicator color={tone.text} />
        ) : (
          <View style={styles.buttonInner}>
            {icon ? <Ionicons name={icon} size={20} color={tone.text} /> : null}
            <Text style={[styles.buttonLabel, { color: tone.text }]}>{label}</Text>
          </View>
        )}
      </Pressable>
    </Animated.View>
  );
}

/** Text-only action: [Help Center], [Download Your Data], [Take a Break Instead]. */
export function DeletedLink({
  label,
  onPress,
  tone = 'secondary',
}: {
  label: string;
  onPress: () => void;
  tone?: 'secondary' | 'primary' | 'red';
}) {
  const color =
    tone === 'primary'
      ? DELETED_COLORS.primary
      : tone === 'red'
        ? DELETED_COLORS.delete
        : DELETED_COLORS.secondary;
  return (
    <Pressable
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      style={({ pressed }) => [styles.link, pressed && { opacity: 0.55 }]}>
      <Text style={[styles.linkText, { color }]}>{label}</Text>
    </Pressable>
  );
}

export function DeletedLabel({ children }: { children: ReactNode }) {
  return <Text style={styles.label}>{children}</Text>;
}

export function DeletedInput(props: TextInputProps) {
  return (
    <TextInput
      {...props}
      placeholderTextColor={props.placeholderTextColor ?? DELETED_COLORS.secondary}
      style={[styles.input, props.style]}
    />
  );
}

export function DeletedTextArea(props: TextInputProps) {
  return (
    <TextInput
      {...props}
      multiline
      textAlignVertical="top"
      placeholderTextColor={props.placeholderTextColor ?? DELETED_COLORS.secondary}
      style={[styles.input, styles.textArea, props.style]}
    />
  );
}

/** Password field with the eye toggle from the brief. */
export function DeletedPasswordField({
  label = 'Password',
  value,
  onChangeText,
  error,
}: {
  label?: string;
  value: string;
  onChangeText: (value: string) => void;
  error?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <View style={styles.fieldBlock}>
      <DeletedLabel>{label}</DeletedLabel>
      <View>
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder="Enter your password"
          placeholderTextColor={DELETED_COLORS.secondary}
          secureTextEntry={!visible}
          autoCapitalize="none"
          autoCorrect={false}
          textContentType="password"
          accessibilityLabel={label}
          style={[styles.input, styles.passwordInput, error ? styles.inputError : null]}
        />
        <Pressable
          onPress={() => setVisible((current) => !current)}
          style={styles.eye}
          accessibilityRole="button"
          accessibilityLabel={visible ? 'Hide password' : 'Show password'}
          hitSlop={8}>
          <Ionicons
            name={visible ? 'eye-off-outline' : 'eye-outline'}
            size={22}
            color={DELETED_COLORS.secondary}
          />
        </Pressable>
      </View>
      {error ? <Text style={styles.fieldError}>{error}</Text> : null}
    </View>
  );
}

export function DeletedReasonPicker({
  label,
  value,
  options,
  onChange,
  sheetTitle = 'Why are you leaving?',
}: {
  label: string;
  value: string;
  options: DeletedReasonOption[];
  onChange: (value: string) => void;
  sheetTitle?: string;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.value === value);

  return (
    <View style={styles.fieldBlock}>
      <DeletedLabel>{label}</DeletedLabel>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${selected?.label ?? 'Choose'}`}
        style={({ pressed }) => [styles.select, pressed && { backgroundColor: DELETED_COLORS.grey }]}>
        <Text style={[styles.selectValue, !selected && { color: DELETED_COLORS.secondary }]}>
          {selected?.label ?? 'Choose a reason'}
        </Text>
        <Ionicons name="chevron-down" size={18} color={DELETED_COLORS.secondary} />
      </Pressable>

      <Modal
        visible={open}
        transparent
        animationType="slide"
        onRequestClose={() => setOpen(false)}>
        <View style={styles.modalRoot}>
          <Pressable
            style={styles.overlay}
            onPress={() => setOpen(false)}
            accessibilityRole="button"
            accessibilityLabel="Close reason picker"
          />
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>{sheetTitle}</Text>
            <ScrollView showsVerticalScrollIndicator={false} style={styles.sheetScroll}>
              {options.map((option) => {
                const active = option.value === value;
                return (
                  <Pressable
                    key={option.value}
                    onPress={() => {
                      Haptics.selectionAsync().catch(() => {});
                      onChange(option.value);
                      setOpen(false);
                    }}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: active }}
                    style={({ pressed }) => [
                      styles.reasonRow,
                      pressed && { backgroundColor: DELETED_COLORS.input },
                    ]}>
                    <View style={styles.reasonBody}>
                      <Text style={styles.reasonLabel}>{option.label}</Text>
                      {option.hint ? <Text style={styles.reasonHint}>{option.hint}</Text> : null}
                    </View>
                    <Ionicons
                      name={active ? 'radio-button-on' : 'radio-button-off'}
                      size={21}
                      color={active ? DELETED_COLORS.primary : DELETED_COLORS.border}
                    />
                  </Pressable>
                );
              })}
              <View style={{ height: 20 }} />
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

export function DeletedWarning({
  title,
  body,
}: {
  title?: string;
  body: string;
}) {
  return (
    <View style={styles.warning}>
      <View style={styles.warningIcon}>
        <Ionicons name="warning-outline" size={21} color={DELETED_COLORS.delete} />
      </View>
      <View style={styles.warningBody}>
        {title ? <Text style={styles.warningTitle}>{title}</Text> : null}
        <Text style={styles.warningText}>{body}</Text>
      </View>
    </View>
  );
}

export function DeletedStep({
  number,
  title,
  detail,
  done = false,
}: {
  number: number;
  title: string;
  detail?: string;
  done?: boolean;
}) {
  return (
    <View style={styles.step}>
      <View
        style={[
          styles.stepNumber,
          done && { backgroundColor: DELETED_COLORS.black, borderColor: DELETED_COLORS.black },
        ]}>
        {done ? (
          <Ionicons name="checkmark" size={15} color={DELETED_COLORS.white} />
        ) : (
          <Text style={styles.stepNumberText}>{number}</Text>
        )}
      </View>
      <View style={styles.stepBody}>
        <Text style={styles.stepTitle}>{title}</Text>
        {detail ? <Text style={styles.stepDetail}>{detail}</Text> : null}
      </View>
    </View>
  );
}

export function DeletedError({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <View style={styles.errorBox} accessibilityRole="alert">
      <Ionicons name="alert-circle-outline" size={18} color={DELETED_COLORS.delete} />
      <Text style={styles.errorText}>{message}</Text>
    </View>
  );
}

export function DeletedDivider() {
  return <View style={styles.divider} />;
}

export function DeletedFootnote({ children }: { children: ReactNode }) {
  return <Text style={styles.footnote}>{children}</Text>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: DELETED_COLORS.background },
  page: {
    flexGrow: 1,
    alignItems: 'stretch',
    paddingHorizontal: 24,
    paddingTop: 8,
    paddingBottom: 40,
    gap: 12,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
  },
  pageFill: { justifyContent: 'center' },
  header: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerSide: { width: 52, alignItems: 'flex-start' },
  headerRight: { alignItems: 'flex-end' },
  headerButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '600', color: DELETED_COLORS.text },
  illustrationWrap: { alignItems: 'center', paddingTop: 18, paddingBottom: 6 },
  illustration: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: DELETED_COLORS.illustrationBackground,
    borderWidth: 1,
    borderColor: '#EFEFEF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  illustrationBadge: {
    position: 'absolute',
    right: 18,
    bottom: 18,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: DELETED_COLORS.white,
    borderWidth: 1,
    borderColor: DELETED_COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700',
    color: DELETED_COLORS.text,
    textAlign: 'center',
    marginTop: 4,
  },
  body: {
    fontSize: 15,
    lineHeight: 21,
    color: DELETED_COLORS.secondary,
    textAlign: 'center',
    maxWidth: 360,
    alignSelf: 'center',
  },
  countdown: { paddingVertical: 4, alignItems: 'center', gap: 4 },
  countdownHeadline: {
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '700',
    color: DELETED_COLORS.text,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  countdownDetail: {
    fontSize: 13,
    lineHeight: 18,
    color: DELETED_COLORS.secondary,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: DELETED_COLORS.border,
    borderRadius: 10,
    backgroundColor: DELETED_COLORS.white,
    overflow: 'hidden',
  },
  infoRow: {
    minHeight: 47,
    paddingHorizontal: 15,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 14,
  },
  infoRowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: DELETED_COLORS.border },
  infoLabel: { fontSize: 14, color: DELETED_COLORS.secondary },
  infoValue: { fontSize: 14, fontWeight: '600', color: DELETED_COLORS.text, textAlign: 'right', flexShrink: 1 },
  button: {
    height: 48,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  buttonInner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  buttonLabel: { fontSize: 16, fontWeight: '700' },
  link: { minHeight: 32, alignItems: 'center', justifyContent: 'center', paddingVertical: 6 },
  linkText: { fontSize: 14, fontWeight: '600' },
  label: { fontSize: 13, fontWeight: '600', color: DELETED_COLORS.text },
  fieldBlock: { gap: 8 },
  input: {
    minHeight: 48,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: DELETED_COLORS.border,
    borderRadius: 8,
    backgroundColor: DELETED_COLORS.input,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: DELETED_COLORS.text,
  },
  textArea: { minHeight: 92, paddingTop: 14 },
  passwordInput: { paddingRight: 48 },
  inputError: { borderColor: DELETED_COLORS.delete },
  eye: {
    position: 'absolute',
    right: 0,
    top: 0,
    height: 48,
    width: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fieldError: { fontSize: 12, color: DELETED_COLORS.delete },
  select: {
    minHeight: 48,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: DELETED_COLORS.border,
    borderRadius: 8,
    backgroundColor: DELETED_COLORS.input,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  selectValue: { flex: 1, fontSize: 15, color: DELETED_COLORS.text },
  modalRoot: { flex: 1, justifyContent: 'flex-end' },
  overlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: {
    backgroundColor: DELETED_COLORS.white,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: 10,
    paddingHorizontal: 20,
    paddingBottom: 28,
    maxHeight: '74%',
  },
  sheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: DELETED_COLORS.border,
    alignSelf: 'center',
    marginBottom: 12,
  },
  sheetTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: DELETED_COLORS.text,
    textAlign: 'center',
    marginBottom: 8,
  },
  sheetScroll: { flexGrow: 0 },
  reasonRow: {
    minHeight: 58,
    paddingVertical: 10,
    paddingHorizontal: 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#EFEFEF',
  },
  reasonBody: { flex: 1, gap: 2 },
  reasonLabel: { fontSize: 16, color: DELETED_COLORS.text },
  reasonHint: { fontSize: 12, lineHeight: 17, color: DELETED_COLORS.secondary },
  warning: {
    flexDirection: 'row',
    gap: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: DELETED_COLORS.deleteBorder,
    backgroundColor: DELETED_COLORS.deleteSoft,
    padding: 14,
  },
  warningIcon: { paddingTop: 1 },
  warningBody: { flex: 1, gap: 4 },
  warningTitle: { fontSize: 15, fontWeight: '700', color: DELETED_COLORS.delete },
  warningText: { fontSize: 13, lineHeight: 19, color: DELETED_COLORS.text },
  step: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  stepNumber: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: DELETED_COLORS.border,
    backgroundColor: DELETED_COLORS.white,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  stepNumberText: { fontSize: 12, fontWeight: '700', color: DELETED_COLORS.secondary },
  stepBody: { flex: 1, gap: 2 },
  stepTitle: { fontSize: 15, fontWeight: '600', color: DELETED_COLORS.text },
  stepDetail: { fontSize: 13, lineHeight: 18, color: DELETED_COLORS.secondary },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: DELETED_COLORS.deleteSoft,
    borderRadius: 8,
    padding: 11,
  },
  errorText: { flex: 1, fontSize: 13, lineHeight: 18, color: DELETED_COLORS.delete },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: DELETED_COLORS.border, marginVertical: 4 },
  footnote: { fontSize: 12, lineHeight: 17, color: DELETED_COLORS.secondary, textAlign: 'center' },
});
