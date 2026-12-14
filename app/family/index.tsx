/**
 * Family Center — /family
 *
 * The supervisor's hub: today's usage, the daily limit, the content filter,
 * pending approvals and recent activity. Limits can be changed in place and
 * the header updates with the change.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader } from '@/components/ui/AppHeader';
import { Badge, Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { ListRow } from '@/components/ui/ListRow';
import { MetricTile } from '@/components/ui/MetricTile';
import { Sheet, SheetRow } from '@/components/ui/Sheet';
import { SPACE } from '@/lib/design';
import { familyRepo } from '@/lib/spec/repository';
import type { FamilyState } from '@/lib/spec/fixtures';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';
import { go } from '@/utils/navigation';

export default function FamilyCenterScreen() {
  const theme = useTheme();
  const [state, setState] = useState<FamilyState | null>(null);
  const [error, setError] = useState('');
  const [limitPicker, setLimitPicker] = useState(false);
  const [limits, setLimits] = useState({ dailyLimit: '2 hours', filter: 'Standard' as 'Standard' | 'Strict' });

  useEffect(() => {
    familyRepo.state().then((result) => {
      if (result.status === 'error') {
        setError(result.message);
        return;
      }
      setState(result.data);
      setLimits({ dailyLimit: result.data.dailyLimit, filter: result.data.contentFilter });
    });
  }, []);

  if (error) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}>
        <AppHeader title="Family Center" />
        <View style={styles.center}>
          <Text style={[type.body, { color: theme.textMuted }]}>{error}</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!state) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}>
        <AppHeader title="Family Center" />
        <View style={styles.center}>
          <ActivityIndicator color={theme.accent} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['bottom']}>
      <AppHeader title="Family Center" subtitle={state.status} />
      <ScrollView contentContainerStyle={styles.content}>
        <Card style={styles.teen}>
          <Image source={{ uri: state.teen.avatar }} style={styles.avatar} />
          <View style={styles.teenBody}>
            <Text style={[type.h3, { color: theme.text }]}>{state.teen.name}</Text>
            <Text style={[type.caption, { color: theme.textMuted }]}>@{state.teen.username}</Text>
          </View>
          <Badge label={state.status} tone={state.status === 'Active' ? 'success' : 'warning'} />
        </Card>

        <View style={styles.tiles}>
          <MetricTile label="Today" value={state.usageToday} change="of your limit" icon="time-outline" progress={0.85} />
          <MetricTile
            label="Daily limit"
            value={limits.dailyLimit}
            change="Tap to change"
            icon="hourglass-outline"
          />
        </View>

        <Card style={styles.group} padding={0}>
          <ListRow
            title="Daily time limit"
            subtitle="A reminder, then a pause for the day"
            right={<Text style={[type.label, { color: theme.accent }]}>{limits.dailyLimit}</Text>}
            onPress={() => setLimitPicker(true)}
          />
          <ListRow
            title="Content filter"
            subtitle={limits.filter === 'Standard' ? 'Some sensitive content is hidden' : 'More content is hidden'}
            right={<Text style={[type.label, { color: theme.accent }]}>{limits.filter}</Text>}
            onPress={() => setLimits((prev) => ({ ...prev, filter: prev.filter === 'Standard' ? 'Strict' : 'Standard' }))}
          />
          <ListRow
            title="Supervised accounts"
            subtitle={`${state.supervisor.name} supervises ${state.teen.name}`}
            onPress={() => go('/family/pair')}
            divider={false}
          />
        </Card>

        <Text style={[type.label, { color: theme.text }]}>Waiting for approval</Text>
        {state.approvals.length === 0 ? (
          <Text style={[type.caption, { color: theme.textMuted }]}>Nothing needs you right now.</Text>
        ) : (
          state.approvals.map((item) => (
            <Card key={item.id} flat style={styles.approval}>
              <Text style={[type.bodyStrong, { color: theme.text }]}>{item.title}</Text>
              <Text style={[type.caption, { color: theme.textMuted }]}>{item.detail}</Text>
              <View style={styles.approvalButtons}>
                <Button label="Approve" size="sm" onPress={() => undefined} />
                <Button label="Decline" size="sm" variant="secondary" onPress={() => undefined} />
              </View>
            </Card>
          ))
        )}

        <Text style={[type.label, { color: theme.text }]}>Recent activity</Text>
        {state.activity.map((row) => (
          <View key={row.id} style={styles.activity}>
            <Ionicons name="ellipse" size={6} color={theme.textMuted} />
            <View style={styles.activityBody}>
              <Text style={[type.body, { color: theme.text }]}>{row.label}</Text>
              <Text style={[type.caption, { color: theme.textMuted }]}>{row.time}</Text>
            </View>
          </View>
        ))}

        <Button label="Guardian pairing" variant="secondary" onPress={() => go('/family/pair')} fullWidth />
      </ScrollView>

      <Sheet visible={limitPicker} onClose={() => setLimitPicker(false)} title="Daily time limit">
        {['30 minutes', '1 hour', '2 hours', '3 hours', 'No limit'].map((option) => (
          <SheetRow
            key={option}
            label={option}
            selected={limits.dailyLimit === option}
            onPress={() => {
              setLimits((prev) => ({ ...prev, dailyLimit: option }));
              void familyRepo.limits(option, limits.filter);
              setLimitPicker(false);
            }}
          />
        ))}
      </Sheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { padding: SPACE.lg, gap: SPACE.md, paddingBottom: SPACE.huge },
  teen: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md },
  avatar: { width: 52, height: 52, borderRadius: 26, backgroundColor: '#EFEFEF' },
  teenBody: { flex: 1, gap: SPACE.xxs },
  tiles: { flexDirection: 'row', gap: SPACE.md },
  group: { overflow: 'hidden' },
  approval: { gap: SPACE.xs },
  approvalButtons: { flexDirection: 'row', gap: SPACE.sm, marginTop: SPACE.xs },
  activity: { flexDirection: 'row', gap: SPACE.sm, alignItems: 'center' },
  activityBody: { flex: 1 },
});
