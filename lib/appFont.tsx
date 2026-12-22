/**
 * Global app text defaults.
 *
 * React Native Text and TextInput use the system font when no fontFamily is
 * set. This wrapper fills in TikTok Sans for Latin, Greek and Cyrillic text,
 * keeps explicit fonts (brand, handwriting, mono and editor presets), and
 * leaves the system sans font in place for scripts TikTok Sans does not cover.
 */
import { forwardRef, type ComponentRef, type ReactNode } from 'react';
import * as ReactNative from 'react-native';
import {
  DEFAULT_UI_FONT_FAMILY,
  fonts2026,
  TIKTOK_SANS_FONT_FAMILIES,
} from '@/src/theme/fonts2026';
import { needsSystemSans } from './appFontScript';

const NativeText = ReactNative.Text;
const NativeTextInput = ReactNative.TextInput;

const TIKTOK_SANS_FAMILY_SET = new Set<string>(TIKTOK_SANS_FONT_FAMILIES);

export function textFromChildren(children: ReactNode): string {
  if (typeof children === 'string' || typeof children === 'number' || typeof children === 'bigint') {
    return String(children);
  }
  if (Array.isArray(children)) return children.map((child) => textFromChildren(child)).join('');
  if (children && typeof children === 'object' && 'props' in children) {
    const props = (children as { props?: { children?: ReactNode } }).props;
    return textFromChildren(props?.children);
  }
  return '';
}

function familyForWeight(weight: ReactNative.TextStyle['fontWeight']): string {
  const value = typeof weight === 'number' ? weight : Number.parseInt(String(weight ?? '400'), 10) || 400;
  if (value >= 700) return fonts2026.sansBold;
  if (value >= 600) return fonts2026.sansSemiBold;
  if (value >= 500) return fonts2026.sansMedium;
  return DEFAULT_UI_FONT_FAMILY;
}

export function withDefaultFont(
  style: ReactNative.StyleProp<ReactNative.TextStyle>,
  text: string,
): ReactNative.StyleProp<ReactNative.TextStyle> {
  const flat = (ReactNative.StyleSheet.flatten(style) ?? {}) as ReactNative.TextStyle;

  if (needsSystemSans(text)) {
    // The system sans font covers Arabic, Hebrew, Hindi, Thai and CJK.
    if (!flat.fontFamily) return style;
    const { fontFamily: _drop, ...rest } = flat;
    return rest;
  }

  if (flat.fontFamily) {
    // Keep explicit roles such as DM Sans, Caveat, DM Mono and editor fonts.
    return style;
  }

  const family = familyForWeight(flat.fontWeight);
  // A legacy alias is already covered by the registered TikTok Sans faces.
  if (TIKTOK_SANS_FAMILY_SET.has(family)) {
    return [style, { fontFamily: family, fontWeight: 'normal' }];
  }
  return [style, { fontFamily: family }];
}

export const AppText = forwardRef<ComponentRef<typeof NativeText>, ReactNative.TextProps>(
  function AppText({ style, children, allowFontScaling = false, ...props }, ref) {
    return (
      <NativeText ref={ref} {...props} allowFontScaling={allowFontScaling} style={withDefaultFont(style, textFromChildren(children))}>
        {children}
      </NativeText>
    );
  },
);

export const AppInput = forwardRef<ComponentRef<typeof NativeTextInput>, ReactNative.TextInputProps>(
  function AppInput({ style, value, defaultValue, placeholder, allowFontScaling = false, ...props }, ref) {
    const text = value ?? defaultValue ?? placeholder ?? '';
    return (
      <NativeTextInput
        ref={ref}
        {...props}
        allowFontScaling={allowFontScaling}
        value={value}
        defaultValue={defaultValue}
        placeholder={placeholder}
        style={withDefaultFont(style, String(text))}
      />
    );
  },
);
