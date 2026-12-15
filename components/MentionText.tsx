import { Text, type StyleProp, type TextStyle } from 'react-native';
import { useTheme } from '@/lib/theme';
import { hashtagRoute, mentionRoute, parseCaption } from '@/lib/postText';
import { go } from '@/utils/navigation';
import { fonts2026 } from '@/src/theme/fonts2026';

export function MentionText({ text, style }: { text: string; style?: StyleProp<TextStyle> }) {
  const theme = useTheme();
  return <Text style={[{ color: theme.text, fontFamily: fonts2026.body, fontSize: 16 }, style]}>
    {parseCaption(text).map((part) => part.type === 'text' ? <Text key={part.key}>{part.value}</Text> : <Text key={part.key} accessibilityRole="link" onPress={() => go(part.type === 'mention' ? mentionRoute(part.value) : hashtagRoute(part.value))} style={{ color: theme.accent, fontFamily: fonts2026.body, fontWeight: '700' }}>{part.type === 'mention' ? '@' : '#'}{part.value}</Text>)}
  </Text>;
}
