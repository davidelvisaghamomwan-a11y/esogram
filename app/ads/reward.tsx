/**
 * Rewarded ad screen — /ads/reward
 *
 * Deep links: esogram://ads/reward and https://esogram.app/ads/reward
 * `?reward=COINS` preselects an option. The reward is granted by the Worker on
 * claim, so the same account cannot claim twice for one ad unit in a day.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AD_REWARDS, AD_UNITS, type AdReward } from '@/config/ads';
import { RewardedAdModal } from '@/components/ads/RewardedAdModal';
import { useLayout } from '@/lib/layout';
import { useTheme } from '@/lib/theme';
import { useAdStore } from '@/store/adStore';
import { useNotificationStore } from '@/store/notificationStore';
import { goBack } from '@/utils/navigation';

export default function RewardScreen() {
  const theme = useTheme();
  const layout = useLayout();
  const params = useLocalSearchParams<{ reward?: string }>();
  const initial =
    AD_REWARDS.find((reward) => reward.type === String(params.reward ?? '').toUpperCase()) ??
    AD_REWARDS[0];
  const [selected, setSelected] = useState<AdReward>(initial);
  const [open, setOpen] = useState(false);
  const adsRemoved = useAdStore((state) => state.adsRemoved);
  const syncAds = useAdStore((state) => state.sync);
  const rewardCoins = useAdStore((state) => state.rewardCoins);
  const aiCredits = useAdStore((state) => state.aiCredits);

  const start = () => {
    if (!AD_UNITS[selected.unit]) {
      useNotificationStore.getState().flash('Rewarded ads are not configured for this app build yet.');
      return;
    }
    const allowed = useAdStore.getState().showRewarded(selected);
    if (!allowed) {
      useNotificationStore.getState().flash('Ads are off for this account');
      return;
    }
    setOpen(true);
  };

  const rewarded = (reward: AdReward) => {
    void syncAds();
    useNotificationStore.getState().flash(
      `+${reward.amount} ${reward.type === 'COINS' ? 'Reward points' : 'AI generation'} added after Google verification.`
    );
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { paddingHorizontal: layout.gutter, borderColor: theme.border }]}>
        <Pressable onPress={() => goBack('/ads')} style={styles.back} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: theme.text }]}>Watch an ad</Text>
        <View style={styles.back} />
      </View>

      <View style={{ padding: layout.gutter, gap: 14 }}>
        <Text style={[styles.intro, { color: theme.textMuted }]}>
          Pick one reward. Google confirms the completed ad before Esogram credits it.
        </Text>

        {AD_REWARDS.map((reward) => {
          const active = selected.type === reward.type;
          return (
            <Pressable
              key={reward.type}
              onPress={() => setSelected(reward)}
              style={[
                styles.option,
                {
                  borderColor: active ? theme.accent : theme.border,
                  backgroundColor: theme.surface,
                },
              ]}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
              accessibilityLabel={reward.label}>
              <View style={[styles.optionIcon, { backgroundColor: active ? '#FFC107' : theme.border }]}>
                <Ionicons
                  name={reward.type === 'COINS' ? 'cash-outline' : 'sparkles-outline'}
                  size={20}
                  color="#000000"
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.optionTitle, { color: theme.text }]}>{reward.label}</Text>
                <Text style={[styles.optionDetail, { color: theme.textMuted }]}>{reward.detail}</Text>
              </View>
              <Ionicons
                name={active ? 'radio-button-on' : 'radio-button-off'}
                size={20}
                color={active ? theme.accent : theme.textMuted}
              />
            </Pressable>
          );
        })}

        <View style={[styles.balanceLine, { borderColor: theme.border }]}>
          <Text style={{ color: theme.textMuted, fontSize: 12 }}>
            Reward points {rewardCoins} · AI generations {aiCredits}
          </Text>
        </View>

        <Pressable
          onPress={start}
          disabled={adsRemoved}
          style={[styles.primary, { backgroundColor: theme.accent, opacity: adsRemoved ? 0.5 : 1 }]}
          accessibilityRole="button"
          accessibilityLabel="Start the rewarded ad">
          <Ionicons name="play" size={18} color={theme.onAccent} />
          <Text style={[styles.primaryText, { color: theme.onAccent }]}>Watch ad · {selected.label}</Text>
        </Pressable>
        <Text style={[styles.note, { color: theme.textMuted }]}>
          {adsRemoved
            ? 'Ads are off for this account, so rewarded ads are off too.'
            : 'Rewards are credited only after Google's server-side verification. Reward points cannot be gifted or withdrawn.'}
        </Text>
      </View>

      <RewardedAdModal
        visible={open}
        reward={selected}
        onClose={() => setOpen(false)}
        onRewarded={rewarded}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: 16, fontWeight: '700' },
  intro: { fontSize: 13, lineHeight: 18 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    padding: 14,
    minHeight: 64,
  },
  optionIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionTitle: { fontSize: 14, fontWeight: '800' },
  optionDetail: { fontSize: 12, marginTop: 2 },
  balanceLine: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 10 },
  primary: {
    minHeight: 48,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  primaryText: { fontSize: 14, fontWeight: '800' },
  note: { fontSize: 11, lineHeight: 16 },
});
