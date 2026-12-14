/**
 * Channel controls — /broadcast/:channelId/controls
 *
 * The creator side of a channel: who can join, who may reply, mute, the
 * subscriber list and the end-channel action. Every row changes its own state
 * and the header shows the result.
 */
import { useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader } from '@/components/ui/AppHeader';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { ListRow } from '@/components/ui/ListRow';
import { Sheet, SheetRow } from '@/components/ui/Sheet';
import { SPACE } from '@/lib/design';
import { useNotice, Notice } from '@/components/profile/ui';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';
import { go } from '@/utils/navigation';

export default function ChannelControlsScreen() {
  const theme = useTheme();
  const [openJoin, setOpenJoin] = useState(true);
  const [replies, setReplies] = useState(false);
  const [approval, setApproval] = useState(true);
  const [muted, setMuted] = useState(false);
  const [joinPicker, setJoinPicker] = useState(false);
  const [joinMode, setJoinMode] = useState('Open to all followers');
  const { notice, show } = useNotice();

  const toggle = (
    title: string,
    subtitle: string,
    value: boolean,
    onChange: (next: boolean) => void,
    last = false
  ) => (
    <View
      style={[
        styles.row,
        {
          borderBottomColor: theme.border,
          borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth,
        },
      ]}>
      <View style={styles.rowBody}>
        <Text style={[type.label, { color: theme.text }]}>{title}</Text>
        <Text style={[type.caption, { color: theme.textMuted }]}>{subtitle}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        accessibilityLabel={title}
        trackColor={{ true: theme.accent, false: theme.border }}
        thumbColor="#FFFFFF"
      />
    </View>
  );

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['bottom']}>
      <AppHeader title="Channel controls" subtitle="My Official Channel" />
      <View style={styles.content}>
        <Card style={styles.group} padding={0}>
          <ListRow title="Subscribers" subtitle="847K subscribers" onPress={() => show('Subscriber list')} />
          <ListRow title="Who can join" subtitle={joinMode} onPress={() => setJoinPicker(true)} divider={false} />
        </Card>

        <Card style={styles.group} padding={0}>
          {toggle('Open chat', 'Let subscribers reply to posts.', openJoin, setOpenJoin)}
          {toggle('Reply approval', 'You approve a reply before it shows.', approval, setApproval)}
          {toggle('Mute channel', 'Stop notifications for this channel.', muted, setMuted, true)}
        </Card>

        <Card style={styles.group} padding={0}>
          <ListRow title="Add moderators" subtitle="Help with replies and reports" onPress={() => show('Invite sent')} />
          <ListRow title="Reported messages" subtitle="None right now" onPress={() => show('Nothing reported')} />
          <ListRow title="Share channel" subtitle="Send the link to a friend" onPress={() => show('Link copied')} divider={false} />
        </Card>

        <Button
          label="End channel"
          variant="danger"
          onPress={() => show('Ending a channel is off in this build')}
          fullWidth
        />
        <Button label="Back to channel" variant="ghost" onPress={() => go('/broadcast/demo')} fullWidth />
      </View>

      <Sheet visible={joinPicker} onClose={() => setJoinPicker(false)} title="Who can join">
        {['Open to all followers', 'Invite only', 'Close friends only'].map((mode) => (
          <SheetRow
            key={mode}
            label={mode}
            selected={joinMode === mode}
            onPress={() => {
              setJoinMode(mode);
              setJoinPicker(false);
            }}
          />
        ))}
      </Sheet>

      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: SPACE.lg, gap: SPACE.md },
  group: { overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.md,
    paddingHorizontal: SPACE.lg,
    paddingVertical: SPACE.md,
    minHeight: SPACE.giant,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'transparent',
  },
  rowBody: { flex: 1, gap: SPACE.xxs },
});
