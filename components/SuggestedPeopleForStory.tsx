import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { toImageSource } from '@/lib/feed';
import type { SearchUser } from '@/lib/api';
import { useTheme } from '@/lib/theme';
import { fonts2026 } from '@/src/theme/fonts2026';

export function SuggestedPeopleForStory({ person, selected, disabled, onPress }: { person: SearchUser; selected: boolean; disabled?: boolean; onPress: () => void }) {
  const theme = useTheme();
  const photo = toImageSource(person.avatar);
  return (
    <View style={styles.row}>
      {photo ? <Image source={photo} style={styles.avatar} /> : <View style={[styles.avatar, styles.initial, { backgroundColor: theme.surface }]}><Text style={{ color: theme.text }}>{person.username.slice(0, 1).toUpperCase()}</Text></View>}
      <View style={styles.info}>
        <Text numberOfLines={1} style={[styles.username, { color: theme.text }]}>@{person.username}</Text>
        <Text numberOfLines={1} style={[styles.name, { color: theme.textMuted }]}>{person.displayName}</Text>
      </View>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${selected ? 'Remove' : 'Mention'} ${person.username}`} disabled={disabled} onPress={onPress} style={[styles.button, { backgroundColor: selected ? theme.surface : theme.accent }]}>
        <Text style={[styles.plus, { color: selected ? theme.text : theme.onAccent }]}>{selected ? '✓' : '+'}</Text>
      </TouchableOpacity>
    </View>
  );
}
const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 9, gap: 12 },
  avatar: { width: 48, height: 48, borderRadius: 24 },
  initial: { alignItems: 'center', justifyContent: 'center' },
  info: { flex: 1 },
  username: { fontFamily: fonts2026.sansBold, fontSize: 18 },
  name: { fontFamily: fonts2026.body, fontSize: 14 },
  button: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  plus: { fontSize: 27, lineHeight: 32 },
});
