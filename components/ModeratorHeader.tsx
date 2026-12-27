import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '@/lib/theme';

type Props = {
  title: string;
  fallback?: '/moderator' | '/moderator/cloudflare-database' | '/moderator/database' | '/moderator/r2';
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
        <Text style={[s.backIcon, { color: theme.text }]}>‹</Text>
      </Pressable>
      <Text accessibilityRole="header" numberOfLines={1} style={[s.title, { color: theme.text }]}>
        {title}
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14, minHeight: 48 },
  back: { width: 48, height: 48, borderWidth: 1, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  backIcon: { fontSize: 28, lineHeight: 30, fontWeight: '700' },
  title: { flex: 1, fontSize: 24, fontWeight: '900' },
});
