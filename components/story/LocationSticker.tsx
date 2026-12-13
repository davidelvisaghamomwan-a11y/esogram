import { Ionicons } from '@expo/vector-icons';
import { Poppins_700Bold } from '@expo-google-fonts/poppins';
import { useFonts } from 'expo-font';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/lib/theme';
import type { LocationStickerStyle } from '@/lib/storyData';

export function LocationSticker({ name, variant = 'classic' }: { name: string; variant?: LocationStickerStyle }) {
  const theme = useTheme();
  const [fontsLoaded] = useFonts({ Poppins_700Bold });
  const classic = variant === 'classic';
  const textColor = classic ? theme.locationText : theme.overlayText;
  const contents = <>
    <Ionicons name="location" size={20} color={classic ? theme.locationPin : theme.overlayText} />
    <Text numberOfLines={2} style={[styles.text, { color: textColor }, !classic && [styles.lightText, { textShadowColor: theme.mediaBackground }], fontsLoaded && styles.font]}>{name}</Text>
  </>;
  if (variant === 'gradient') {
    return <LinearGradient colors={[theme.aiGradientEnd, theme.ai]} start={{ x: 0, y: 1 }} end={{ x: 1, y: 0 }} style={styles.pill}>{contents}</LinearGradient>;
  }
  return <View style={[
    styles.pill,
    classic && { backgroundColor: theme.locationPill },
    variant === 'outline' && { borderColor: theme.overlayText, borderWidth: 2 },
    variant === 'minimal' && { backgroundColor: 'transparent' },
  ]}>{contents}</View>;
}

const styles = StyleSheet.create({
  pill: { minHeight: 42, maxWidth: 240, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 5, elevation: 3, shadowOpacity: 0.25, shadowRadius: 4, shadowOffset: { width: 0, height: 2 } },
  text: { flexShrink: 1, fontSize: 18, fontWeight: '700' },
  lightText: { fontSize: 16, textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3 },
  font: { fontFamily: 'Poppins_700Bold', fontWeight: 'normal' },
});
