/**
 * Subscriptions — /subscriptions (instaclone://subscriptions)
 *
 * The creators you can support, plus the ones you already subscribe to.
 * A row opens /subscriptions/:username.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useProfileStore } from '@/store/profileStore';
import { useSubscriptionStore } from '@/store/subscriptionStore';
import { go, goBack } from '@/utils/navigation';

export default function SubscriptionsScreen() {
  const theme = useTheme();
  const users = useProfileStore((state) => state.users);
  const me = useProfileStore((state) => state.me);
  const subscriptions = useSubscriptionStore((state) => state.subscriptions);
  const hydrate = useSubscriptionStore((state) => state.hydrate);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  const creators = Object.values(users).filter((user) => user.username !== me).slice(0, 8);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable onPress={() => goBack('/profile')} style={styles.icon} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Subscriptions</Text>
        <View style={styles.icon} />
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
        <View style={[styles.hero, { backgroundColor: theme.surface }]}>
          <Ionicons name="star" size={26} color="#C8A24A" />
          <View style={{ flex: 1 }}>
            <Text style={[styles.heroTitle, { color: theme.text }]}>Support creators</Text>
            <Text style={[styles.heroText, { color: theme.textMuted }]}>
              Get exclusive posts, stories and a subscriber badge.
            </Text>
          </View>
        </View>
        <Text style={[styles.section, { color: theme.textMuted }]}>Creators</Text>
        {creators.map((user) => {
          const sub = subscriptions[user.username];
          return (
            <Pressable
              key={user.username}
              onPress={() => go(`/subscriptions/${user.username}`)}
              style={[styles.row, { borderBottomColor: theme.border }]}
              accessibilityRole="button"
              accessibilityLabel={`Open subscription for ${user.username}`}>
              <View style={[styles.avatar, { backgroundColor: theme.surface }]}>
                <Text style={[styles.initial, { color: theme.text }]}>{user.username.slice(0, 1).toUpperCase()}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.username, { color: theme.text }]}>{user.username}</Text>
                <Text style={[styles.name, { color: theme.textMuted }]}>{user.displayName}</Text>
              </View>
              <Text style={[styles.badge, { color: sub ? '#C8A24A' : theme.accent }]}>
                {sub ? 'Subscribed' : 'Subscribe'}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  icon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700' },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 12, margin: 14, padding: 14, borderRadius: 12 },
  heroTitle: { fontSize: 15, fontWeight: '700' },
  heroText: { fontSize: 12, marginTop: 2, lineHeight: 17 },
  section: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', paddingHorizontal: 14, paddingTop: 8, paddingBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 62, paddingHorizontal: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  avatar: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  initial: { fontSize: 18, fontWeight: '700' },
  username: { fontSize: 14, fontWeight: '700' },
  name: { fontSize: 12, marginTop: 2 },
  badge: { fontSize: 13, fontWeight: '700' },
});
