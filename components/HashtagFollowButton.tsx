import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import { useTheme } from '@/lib/theme';
import { fonts2026 } from '@/src/theme/fonts2026';
export function HashtagFollowButton({ following, disabled, onPress }: { following: boolean; disabled?: boolean; onPress: () => void }) {
  const theme = useTheme();
  return <TouchableOpacity accessibilityRole="button" accessibilityLabel={following ? 'Following hashtag' : 'Follow hashtag'} disabled={disabled} onPress={onPress} style={[styles.button, { backgroundColor: following ? theme.surface : theme.accent, borderColor: theme.border }]}><Text style={[styles.text, { color: following ? theme.text : theme.onAccent }]}>{following ? '✓ Following' : 'Follow'}</Text></TouchableOpacity>;
}
const styles = StyleSheet.create({ button: { borderRadius: 8, borderWidth: 1, paddingHorizontal: 16, paddingVertical: 9 }, text: { fontFamily: fonts2026.sansBold, fontSize: 16 } });
