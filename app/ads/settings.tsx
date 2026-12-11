/**
 * Ad settings — /ads/settings
 *
 * Deep links: instaclone://ads/settings and https://instaclone.app/ads/settings
 * Personalized ads, Premium (ads off), hidden ads and muted advertisers.
 */
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLayout } from '@/lib/layout';
import { useTheme } from '@/lib/theme';
import { useAdStore } from '@/store/adStore';
import { useNotificationStore } from '@/store/notificationStore';
import { goBack } from '@/utils/navigation';

export default function AdSettingsScreen() {
  const theme = useTheme();
  const layout = useLayout();
  const personalized = useAdStore((state) => state.personalizedAds);
  const adsRemoved = useAdStore((state) => state.adsRemoved);
  const hiddenAds = useAdStore((state) => state.hiddenAds);
  const muted = useAdStore((state) => state.mutedAdvertisers);
  const setPersonalized = useAdStore((state) => state.setPersonalized);
  const removeAds = useAdStore((state) => state.removeAds);
  const [busy, setBusy] = useState(false);

  const premium = () =>
    Alert.alert(
      adsRemoved ? 'Ads are off' : 'Remove ads',
      adsRemoved
        ? 'This account already has ads turned off.'
        : 'This turns ads off for your account. In a release build the Premium plan charges through the store first.',
      adsRemoved
        ? [{ text: 'Close', style: 'cancel' }]
        : [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Turn ads off',
              onPress: () => {
                setBusy(true);
                void removeAds()
                  .then((ok) => {
                    useNotificationStore
                      .getState()
                      .flash(ok ? 'Ads are off' : 'Could not change the plan');
                  })
                  .finally(() => setBusy(false));
              },
            },
          ]
    );

  const clearHidden = (unit: string) =>
    useAdStore.setState((state) => ({
      hiddenAds: state.hiddenAds.filter((item) => item !== unit),
    }));

  const unmute = (name: string) =>
    useAdStore.setState((state) => ({
      mutedAdvertisers: state.mutedAdvertisers.filter((item) => item !== name),
    }));

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { paddingHorizontal: layout.gutter, borderColor: theme.border }]}>
        <Pressable onPress={() => goBack('/ads')} style={styles.back} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: theme.text }]}>Ad settings</Text>
        <View style={styles.back} />
      </View>

      <ScrollView contentContainerStyle={{ padding: layout.gutter, gap: 16, paddingBottom: 32 }}>
        <Row
          title="Personalized ads"
          detail="Off means ads use only the app and the place where they appear, not your activity."
          right={
            <Switch
              value={personalized}
              onValueChange={(value) => void setPersonalized(value)}
              trackColor={{ true: theme.accent }}
              accessibilityLabel="Personalized ads"
            />
          }
        />

        <Row
          title={adsRemoved ? 'Ads are off' : 'Remove ads'}
          detail={adsRemoved ? 'Premium is active for this account.' : 'Turn off every ad, including rewarded ads.'}
          right={
            <Pressable
              onPress={premium}
              disabled={adsRemoved || busy}
              style={[
                styles.smallButton,
                { backgroundColor: adsRemoved ? theme.surface : theme.accent },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Remove ads">
              <Text style={{ color: adsRemoved ? theme.textMuted : theme.onAccent, fontSize: 12, fontWeight: '800' }}>
                {adsRemoved ? 'ON' : busy ? '…' : 'UPGRADE'}
              </Text>
            </Pressable>
          }
        />

        <View style={{ gap: 8 }}>
          <Text style={[styles.section, { color: theme.text }]}>Hidden ads ({hiddenAds.length})</Text>
          {hiddenAds.length === 0 ? (
            <Text style={{ color: theme.textMuted, fontSize: 12 }}>
              No hidden ads. Tap the X on an ad to hide it.
            </Text>
          ) : (
            hiddenAds.map((unit) => (
              <View key={unit} style={[styles.listRow, { borderColor: theme.border }]}>
                <Text numberOfLines={1} style={{ color: theme.text, fontSize: 12, flex: 1 }}>
                  {unit}
                </Text>
                <Pressable onPress={() => clearHidden(unit)} accessibilityLabel="Show this ad again">
                  <Text style={{ color: theme.accent, fontSize: 12, fontWeight: '700' }}>Show again</Text>
                </Pressable>
              </View>
            ))
          )}
        </View>

        <View style={{ gap: 8 }}>
          <Text style={[styles.section, { color: theme.text }]}>Muted advertisers ({muted.length})</Text>
          {muted.length === 0 ? (
            <Text style={{ color: theme.textMuted, fontSize: 12 }}>
              No muted advertisers. Choose Mute in “Why this ad?” to stop one.
            </Text>
          ) : (
            muted.map((name) => (
              <View key={name} style={[styles.listRow, { borderColor: theme.border }]}>
                <Text style={{ color: theme.text, fontSize: 12, flex: 1 }}>{name}</Text>
                <Pressable onPress={() => unmute(name)} accessibilityLabel={`Unmute ${name}`}>
                  <Text style={{ color: theme.accent, fontSize: 12, fontWeight: '700' }}>Unmute</Text>
                </Pressable>
              </View>
            ))
          )}
        </View>

        <View style={[styles.explain, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={[styles.section, { color: theme.text }]}>Why this ad?</Text>
          <Text style={{ color: theme.textMuted, fontSize: 12, lineHeight: 18 }}>
            Every paid card carries an Ad badge and the word Sponsored. An ad never covers a live
            broadcast, a story or the camera. Ads between actions keep a three-minute gap, and a
            rewarded ad is always your choice.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Row({
  title,
  detail,
  right,
}: {
  title: string;
  detail: string;
  right: React.ReactNode;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.row, { borderColor: theme.border }]}>
      <View style={{ flex: 1, paddingRight: 12 }}>
        <Text style={[styles.rowTitle, { color: theme.text }]}>{title}</Text>
        <Text style={[styles.rowDetail, { color: theme.textMuted }]}>{detail}</Text>
      </View>
      {right}
    </View>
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
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 52,
  },
  rowTitle: { fontSize: 14, fontWeight: '700' },
  rowDetail: { fontSize: 12, lineHeight: 17, marginTop: 2 },
  smallButton: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8 },
  section: { fontSize: 13, fontWeight: '800' },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  explain: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: 14, gap: 6 },
});
