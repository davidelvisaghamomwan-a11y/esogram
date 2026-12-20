/**
 * The blue "You're Verified" banner on the Esogram Premium page.
 *
 * It is the one place the tick is white: the card itself is the blue-to-purple
 * gradient, so a blue tick would disappear into it. A viewer who is not
 * verified sees the same banner with "Get Verified" and the button opens the
 * verification screen; a verified viewer keeps the Manage button and its
 * verified subscription management screen.
 */
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { BlueGradient } from '@/components/verified/BlueGradient';
import { go } from '@/utils/navigation';

type Props = {
  username: string;
  /** False shows the "Get Verified" version of the same banner. */
  verified?: boolean;
  /** Outer spacing override for the screen that hosts the banner. */
  style?: StyleProp<ViewStyle>;
};

export function VerifiedProfileCard({ username, verified = true, style }: Props) {
  return (
    <BlueGradient style={[styles.card, style]} from="#0095F6" to="#7C3AED">
      <View style={styles.iconWrap}>
        <Ionicons name="checkmark-circle" size={26} color="#FFFFFF" />
      </View>
      <View style={styles.body}>
        <Text style={styles.title}>{verified ? "You're Verified" : 'Get Verified'}</Text>
        <Text style={styles.text} numberOfLines={2}>
          {verified
            ? `@${username} · your blue tick shows everywhere your name appears.`
            : `@${username} · get the blue tick that shows everywhere your name appears.`}
        </Text>
      </View>
      <Pressable
        onPress={() => go(verified ? '/settings/verified/subscribe' : '/settings/verified')}
        style={({ pressed }) => [styles.button, { opacity: pressed ? 0.75 : 1 }]}
        accessibilityRole="button"
        accessibilityLabel={verified ? 'Manage verified subscription' : 'Get verified'}>
        <Text style={styles.buttonText}>{verified ? 'Manage' : 'Get Verified'}</Text>
      </Pressable>
    </BlueGradient>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 16,
    marginTop: 10,
    marginBottom: 4,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 72,
  },
  iconWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flex: 1, minWidth: 0 },
  title: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  text: { color: '#EAF4FF', fontSize: 11, lineHeight: 15, marginTop: 2 },
  button: {
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.24)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
});
