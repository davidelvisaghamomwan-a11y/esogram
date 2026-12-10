/**
 * Creator subscription — /subscriptions/:username
 *   instaclone://subscriptions/alex_travels
 *
 * Pick a plan, pick a payment method, Subscribe. Cancel keeps the row until the
 * period ends and removes the badge.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { SUBSCRIPTION_BENEFITS, SUBSCRIPTION_PLANS, type SubscriptionPlan } from '@/lib/mockAll';
import { useProfileStore } from '@/store/profileStore';
import { useSubscriptionStore } from '@/store/subscriptionStore';
import { go, goBack } from '@/utils/navigation';

const PAYMENTS = ['Card', 'PayPal', 'Apple Pay'];

export default function CreatorSubscriptionScreen() {
  const theme = useTheme();
  const { username: raw } = useLocalSearchParams<{ username?: string }>();
  const username = typeof raw === 'string' ? raw : 'alex_travels';
  const user = useProfileStore((state) => state.users[username]);
  const subscriptions = useSubscriptionStore((state) => state.subscriptions);
  const subscribe = useSubscriptionStore((state) => state.subscribe);
  const cancel = useSubscriptionStore((state) => state.cancel);
  const hydrate = useSubscriptionStore((state) => state.hydrate);
  const [plan, setPlan] = useState<SubscriptionPlan>('monthly');
  const [payment, setPayment] = useState('Card');
  const sub = subscriptions[username];

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  const selected = SUBSCRIPTION_PLANS.find((item) => item.id === plan) ?? SUBSCRIPTION_PLANS[0];

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable onPress={() => goBack('/subscriptions')} style={styles.icon} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Subscription</Text>
        <View style={styles.icon} />
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
        <View style={styles.creator}>
          <View style={[styles.avatar, { backgroundColor: theme.surface }]}>
            <Text style={[styles.initial, { color: theme.text }]}>{username.slice(0, 1).toUpperCase()}</Text>
          </View>
          <Text style={[styles.username, { color: theme.text }]}>{username}</Text>
          <Text style={[styles.name, { color: theme.textMuted }]}>{user?.displayName ?? 'Creator'}</Text>
        </View>

        <Text style={[styles.section, { color: theme.textMuted }]}>Benefits</Text>
        <View style={styles.benefits}>
          {SUBSCRIPTION_BENEFITS.map((benefit) => (
            <View key={benefit} style={styles.benefit}>
              <Ionicons name="checkmark-circle" size={18} color="#0095F6" />
              <Text style={[styles.benefitText, { color: theme.text }]}>{benefit}</Text>
            </View>
          ))}
        </View>

        {sub ? (
          <View style={[styles.active, { borderColor: theme.border }]}>
            <Ionicons name="star" size={22} color="#C8A24A" />
            <View style={{ flex: 1 }}>
              <Text style={[styles.activeTitle, { color: theme.text }]}>Subscribed · {sub.plan}</Text>
              <Text style={[styles.activeText, { color: theme.textMuted }]}>{sub.price} · since {new Date(sub.since).toLocaleDateString()}</Text>
            </View>
            <Pressable
              onPress={() =>
                Alert.alert('Cancel subscription?', 'The badge and subscriber content stop at the end of the period.', [
                  { text: 'Keep', style: 'cancel' },
                  { text: 'Cancel subscription', style: 'destructive', onPress: () => cancel(username) },
                ])
              }
              style={[styles.cancelButton, { borderColor: theme.border }]}
              accessibilityRole="button"
              accessibilityLabel="Cancel subscription">
              <Text style={[styles.cancelText, { color: theme.danger }]}>Cancel</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <Text style={[styles.section, { color: theme.textMuted }]}>Choose a plan</Text>
            {SUBSCRIPTION_PLANS.map((item) => (
              <Pressable
                key={item.id}
                onPress={() => setPlan(item.id)}
                style={[styles.plan, { borderColor: plan === item.id ? theme.text : theme.border }]}
                accessibilityRole="radio"
                accessibilityState={{ selected: plan === item.id }}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.planLabel, { color: theme.text }]}>{item.label}</Text>
                  <Text style={[styles.planNote, { color: theme.textMuted }]}>{item.note}</Text>
                </View>
                <Text style={[styles.price, { color: theme.text }]}>{item.price}</Text>
                <Ionicons name={plan === item.id ? 'radio-button-on' : 'radio-button-off'} size={20} color={theme.text} />
              </Pressable>
            ))}

            <Text style={[styles.section, { color: theme.textMuted }]}>Payment</Text>
            <View style={styles.payments}>
              {PAYMENTS.map((item) => (
                <Pressable
                  key={item}
                  onPress={() => setPayment(item)}
                  style={[styles.payment, { borderColor: payment === item ? theme.text : theme.border }]}
                  accessibilityRole="button">
                  <Text style={[styles.paymentText, { color: theme.text }]}>{item}</Text>
                </Pressable>
              ))}
            </View>

            <Pressable
              onPress={() => {
                subscribe(username, plan, selected.price);
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
                Alert.alert('Subscribed!', `You now support @${username}. The subscriber badge is active.`);
              }}
              style={styles.subscribe}
              accessibilityRole="button"
              accessibilityLabel={`Subscribe for ${selected.price}`}>
              <Text style={styles.subscribeText}>Subscribe · {selected.price}/month</Text>
            </Pressable>
            <Text style={[styles.legal, { color: theme.textMuted }]}>
              Cancel any time. This demo does not charge a card.
            </Text>
          </>
        )}

        <Pressable onPress={() => go(`/profile/${username}`)} style={styles.profileLink} accessibilityRole="button">
          <Text style={[styles.profileLinkText, { color: theme.accent }]}>View profile</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  icon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700' },
  creator: { alignItems: 'center', paddingTop: 20, gap: 4 },
  avatar: { width: 78, height: 78, borderRadius: 39, alignItems: 'center', justifyContent: 'center' },
  initial: { fontSize: 30, fontWeight: '700' },
  username: { fontSize: 16, fontWeight: '700', marginTop: 6 },
  name: { fontSize: 13 },
  section: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', paddingHorizontal: 16, paddingTop: 20, paddingBottom: 8 },
  benefits: { paddingHorizontal: 16, gap: 8 },
  benefit: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  benefitText: { fontSize: 14 },
  plan: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 16, marginBottom: 8, padding: 14, borderRadius: 10, borderWidth: 1.5 },
  planLabel: { fontSize: 15, fontWeight: '700' },
  planNote: { fontSize: 12, marginTop: 2 },
  price: { fontSize: 15, fontWeight: '700' },
  payments: { flexDirection: 'row', gap: 8, paddingHorizontal: 16 },
  payment: { flex: 1, minHeight: 44, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  paymentText: { fontSize: 13, fontWeight: '600' },
  subscribe: { minHeight: 50, borderRadius: 10, backgroundColor: '#0095F6', margin: 16, alignItems: 'center', justifyContent: 'center' },
  subscribeText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  legal: { fontSize: 11, textAlign: 'center', paddingHorizontal: 24 },
  active: { flexDirection: 'row', alignItems: 'center', gap: 10, margin: 16, padding: 14, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth },
  activeTitle: { fontSize: 14, fontWeight: '700' },
  activeText: { fontSize: 12, marginTop: 2 },
  cancelButton: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  cancelText: { fontSize: 12, fontWeight: '700' },
  profileLink: { alignItems: 'center', paddingTop: 22 },
  profileLinkText: { fontSize: 14, fontWeight: '600' },
});
