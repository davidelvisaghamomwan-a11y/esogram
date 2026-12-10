/**
 * The blue "You're Verified" card at the top of your own profile.
 *
 * It is the one place the tick is white: the card itself is the blue-to-purple
 * gradient, so a blue tick would disappear into it.
 */
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { BlueGradient } from '@/components/verified/BlueGradient';
import { go } from '@/utils/navigation';

export function VerifiedProfileCard({ username }: { username: string }) {
  return (
    <BlueGradient style={styles.card} from="#0095F6" to="#7C3AED">
      <View style={styles.iconWrap}>
        <Ionicons name="checkmark-circle" size={26} color="#FFFFFF" />
      </View>
      <View style={styles.body}>
        <Text style={styles.title}>You&apos;re Verified</Text>
        <Text style={styles.text} numberOfLines={2}>
          @{username} · your blue tick shows everywhere your name appears.
        </Text>
      </View>
      <Pressable
        onPress={() => go('/settings/verified/subscribe')}
        style={({ pressed }) => [styles.button, { opacity: pressed ? 0.75 : 1 }]}
        accessibilityRole="button"
        accessibilityLabel="Manage verified subscription">
        <Text style={styles.buttonText}>Manage</Text>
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
