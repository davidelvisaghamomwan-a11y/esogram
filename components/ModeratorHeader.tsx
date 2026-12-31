import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '@/lib/theme';

type Props = {
  title: string;
  /** Where Back goes when there is no screen to return to. */
  fallback?: string;
};

/** Header with the same back action for the header button and Android back. */
export function ModeratorHeader({ title, fallback = '/moderator' }: Props) {
  const theme = useTheme();
  const router = useRouter();
  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace(fallback as never);
  };
  return (
    <View style={s.row}>
      <Pressable
        onPress={goBack}
        accessibilityRole="button"
        accessibilityLabel="Back"
        hitSlop={8}
        style={[s.back, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <Ionicons name="chevron-back" size={24} color={theme.text} />
      </Pressable>
      <Text accessibilityRole="header" numberOfLines={1} style={[s.title, { color: theme.text }]}>
        {title}
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16, minHeight: 48 },
  back: {
    width: 46,
    height: 46,
    borderWidth: 1,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { flex: 1, fontSize: 24, fontWeight: '900' },
});
