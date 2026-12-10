/**
 * Gift settings.
 *
 * Route: /settings/gift
 * Deep links: instaclone://settings/gift, https://instaclone.app/settings/gift
 */
import { Ionicons } from '@expo/vector-icons';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useGiftStore } from '@/store/giftStore';
import { ListRow, Notice, useNotice } from '@/components/profile/ui';
import { go, goBack } from '@/utils/navigation';

const ALLOW = [
  { key: 'everyone' as const, label: 'Everyone' },
  { key: 'followers' as const, label: 'Followers' },
  { key: 'nobody' as const, label: 'Nobody' },
];

export default function GiftSettingsRoute() {
  const theme = useTheme();
  const { safeBottom } = useLayout();
  const settings = useGiftStore((state) => state.settings);
  const setSetting = useGiftStore((state) => state.setSetting);
  const { notice, show } = useNotice();

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable onPress={() => goBack('/settings/messages')} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Gifts</Text>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: safeBottom + 30 }}>
        <Text style={[styles.section, { color: theme.textMuted }]}>Who can send you gifts</Text>
        <View style={styles.segments}>
          {ALLOW.map((option) => {
            const active = settings.allow === option.key;
            return (
              <Pressable
                key={option.key}
                onPress={() => setSetting('allow', option.key)}
                style={[
                  styles.segment,
                  { borderColor: active ? '#FF5C8A' : theme.border, backgroundColor: active ? '#FF5C8A' : 'transparent' },
                ]}
                accessibilityRole="button">
                <Text style={{ color: active ? '#FFFFFF' : theme.text, fontWeight: '600', fontSize: 13 }}>
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <ListRow
          title="Show gifted badge on posts"
          subtitle="“Gifted by …” stays visible under a post."
          right={
            <Switch
              value={settings.showBadge}
              onValueChange={(value) => setSetting('showBadge', value)}
              trackColor={{ true: '#FF5C8A', false: theme.border }}
            />
          }
        />
        <ListRow
          title="Notify on gift"
          subtitle="A push when someone sends you a gift."
          right={
            <Switch
              value={settings.notify}
              onValueChange={(value) => setSetting('notify', value)}
              trackColor={{ true: '#FF5C8A', false: theme.border }}
            />
          }
        />

        <Text style={[styles.section, { color: theme.textMuted }]}>Coins</Text>
        <ListRow title="Buy coins" icon="add-circle-outline" onPress={() => go('/gift/shop')} />
        <ListRow title="Withdraw earnings" icon="cash-outline" onPress={() => go('/gift/history')} />
        <ListRow title="Gift history" icon="gift-outline" onPress={() => go('/gift/history')} />
        <ListRow
          title="Blocked gifters"
          icon="ban-outline"
          onPress={() => {
            show('Use Settings → Blocked accounts');
            go('/settings/blocked');
          }}
        />
      </ScrollView>

      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 16, fontWeight: '700' },
  section: { fontSize: 12, fontWeight: '600', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8, textTransform: 'uppercase', letterSpacing: 0.4 },
  segments: { flexDirection: 'row', gap: 8, paddingHorizontal: 16 },
  segment: { flex: 1, height: 40, borderRadius: 8, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
