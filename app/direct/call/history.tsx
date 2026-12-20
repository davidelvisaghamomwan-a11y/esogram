/**
 * Call history — esogram://direct/call/history
 * https://esogram.app/direct/call/history
 *
 * Tabs All / Missed / Audio / Video. Swipe a row for Delete and Block. The
 * phone button starts a new call of the same type.
 */
import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Alert, Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Swipeable } from 'react-native-gesture-handler';
import {
  callDuration,
  callTime,
  callTypeLabel,
  type Call,
  type CallHistoryFilter,
} from '@/lib/mockCalls';
import { useCallStore } from '@/store/callStore';
import { useProfileStore } from '@/store/profileStore';
import { Empty, Notice, ScreenHeader, useNotice } from '@/components/profile/ui';
import { go } from '@/utils/navigation';

const TABS: { value: CallHistoryFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'missed', label: 'Missed' },
  { value: 'audio', label: 'Audio' },
  { value: 'video', label: 'Video' },
];

export default function CallHistoryScreen() {
  const history = useCallStore((state) => state.history);
  const settings = useCallStore((state) => state.settings);
  const startCall = useCallStore((state) => state.startCall);
  const deleteHistory = useCallStore((state) => state.deleteHistory);
  const clearHistory = useCallStore((state) => state.clearHistory);
  const blockCaller = useCallStore((state) => state.blockCaller);
  const users = useProfileStore((state) => state.users);
  const [filter, setFilter] = useState<CallHistoryFilter>('all');
  const { notice, show } = useNotice();

  const rows = useMemo(() => {
    return history
      .filter((call) => {
        if (filter === 'all') return true;
        if (filter === 'missed') return call.status === 'missed';
        if (filter === 'audio') return call.type === 'audio';
        return call.type === 'video' || call.type === 'group';
      })
      .sort((a, b) => (a.endedAt ?? '') < (b.endedAt ?? '') ? 1 : -1);
  }, [filter, history]);

  const callBack = (call: Call) => {
    const type = call.type === 'group' ? 'group' : call.type;
    const started = startCall({ threadId: call.threadId, type });
    if (!started) {
      show('Could not start the call. Check call settings.');
      return;
    }
    const path =
      type === 'group'
        ? `/direct/t/${call.threadId}/call/group`
        : type === 'audio'
          ? `/direct/t/${call.threadId}/call/audio`
          : `/direct/t/${call.threadId}/call/video`;
    go(path);
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScreenHeader
        title="Calls"
        right={
          <View style={styles.headerRight}>
            <Pressable
              onPress={() => go('/settings/calls')}
              style={styles.headerButton}
              accessibilityRole="button"
              accessibilityLabel="Call settings">
              <Ionicons name="settings-outline" size={22} color="#000000" />
            </Pressable>
            {history.length ? (
              <Pressable
                onPress={() =>
                  Alert.alert('Clear call history?', 'This removes every call from this device.', [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Clear',
                      style: 'destructive',
                      onPress: () => {
                        clearHistory();
                        show('Call history cleared');
                      },
                    },
                  ])
                }
                style={styles.headerButton}
                accessibilityRole="button"
                accessibilityLabel="Clear all calls">
                <Text style={styles.clearText}>Clear</Text>
              </Pressable>
            ) : null}
          </View>
        }
      />

      <View style={styles.tabRow}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
          {TABS.map((tab) => (
            <Pressable
              key={tab.value}
              onPress={() => setFilter(tab.value)}
              style={[styles.tab, filter === tab.value && styles.tabActive]}
              accessibilityRole="tab"
              accessibilityState={{ selected: filter === tab.value }}>
              <Text style={[styles.tabText, filter === tab.value && styles.tabTextActive]}>
                {tab.label}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      {!settings.showHistory ? (
        <View style={styles.notice}>
          <Ionicons name="eye-off-outline" size={20} color="#737373" />
          <Text style={styles.noticeText}>
            Call history is hidden. Turn it on in Call settings to see your calls.
          </Text>
        </View>
      ) : rows.length === 0 ? (
        <Empty text={filter === 'missed' ? 'No missed calls' : 'No calls yet'} />
      ) : (
        <ScrollView contentContainerStyle={styles.list}>
          {rows.map((call) => (
            <HistoryRow
              key={call.id}
              call={call}
              name={users[call.username]?.displayName ?? call.username}
              avatar={users[call.username]?.avatar ?? call.avatarUrl}
              onCall={() => callBack(call)}
              onDelete={() => {
                deleteHistory(call.id);
                show('Call deleted');
              }}
              onBlock={() => {
                Alert.alert(`Block ${call.username}?`, 'They cannot call or message you.', [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Block',
                    style: 'destructive',
                    onPress: () => {
                      blockCaller(call.username);
                      show(`@${call.username} blocked`);
                    },
                  },
                ]);
              }}
            />
          ))}
        </ScrollView>
      )}
      <Notice message={notice} />
    </SafeAreaView>
  );
}

function HistoryRow({
  call,
  name,
  avatar,
  onCall,
  onDelete,
  onBlock,
}: {
  call: Call;
  name: string;
  avatar: string;
  onCall: () => void;
  onDelete: () => void;
  onBlock: () => void;
}) {
  const missed = call.status === 'missed';
  const declined = call.status === 'declined';
  const incoming = call.direction === 'incoming';
  return (
    <Swipeable
      overshootRight={false}
      renderRightActions={() => (
        <View style={styles.swipeActions}>
          <Pressable onPress={onDelete} style={[styles.swipeButton, { backgroundColor: '#737373' }]}>
            <Text style={styles.swipeText}>Delete</Text>
          </Pressable>
          <Pressable onPress={onBlock} style={[styles.swipeButton, { backgroundColor: '#FF3040' }]}>
            <Text style={styles.swipeText}>Block</Text>
          </Pressable>
        </View>
      )}>
      <Pressable
        onPress={onCall}
        style={styles.row}
        accessibilityRole="button"
        accessibilityLabel={`${missed ? 'Missed ' : ''}${callTypeLabel(call.type)} call with ${call.username}`}>
        <Image source={{ uri: avatar }} style={styles.avatar} />
        <View style={styles.rowText}>
          <Text style={[styles.username, missed && styles.missed]} numberOfLines={1}>
            {call.username === 'Kyoto crew' ? name : call.username}
          </Text>
          <View style={styles.metaRow}>
            <Ionicons
              name={call.type === 'audio' ? 'call' : 'videocam'}
              size={13}
              color={missed ? '#FF3040' : '#737373'}
            />
            <Text style={[styles.meta, missed && styles.missed]}>
              {missed
                ? `Missed ${call.type === 'audio' ? 'audio' : 'video'} call`
                : declined
                  ? 'Declined call'
                  : `${incoming ? 'Incoming' : 'Outgoing'} ${callTypeLabel(call.type).toLowerCase()} · ${
                      call.duration ? callDuration(call.duration) : '0:00'
                    }`}
            </Text>
          </View>
          <Text style={styles.time}>{callTime(call.endedAt ?? call.startedAt)}</Text>
        </View>
        <Pressable
          onPress={onCall}
          style={styles.callButton}
          accessibilityRole="button"
          accessibilityLabel={`Call ${call.username} back`}>
          <Ionicons
            name={call.type === 'audio' ? 'call' : 'videocam'}
            size={21}
            color="#0095F6"
          />
        </Pressable>
      </Pressable>
    </Swipeable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FFFFFF' },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  headerButton: { minWidth: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  clearText: { color: '#0095F6', fontSize: 14, fontWeight: '700' },
  tabRow: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#DBDBDB' },
  tabs: { gap: 8, paddingHorizontal: 12, paddingVertical: 9 },
  tab: { minHeight: 34, paddingHorizontal: 14, borderRadius: 17, backgroundColor: '#EFEFEF', alignItems: 'center', justifyContent: 'center' },
  tabActive: { backgroundColor: '#000000' },
  tabText: { color: '#000000', fontSize: 13, fontWeight: '600' },
  tabTextActive: { color: '#FFFFFF' },
  list: { paddingBottom: 30 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 70,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#DBDBDB',
  },
  avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#EFEFEF' },
  rowText: { flex: 1, minWidth: 0 },
  username: { color: '#000000', fontSize: 14, fontWeight: '700' },
  missed: { color: '#FF3040' },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3 },
  meta: { color: '#737373', fontSize: 12 },
  time: { color: '#8E8E8E', fontSize: 11, marginTop: 3 },
  callButton: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#F2F7FC', alignItems: 'center', justifyContent: 'center' },
  swipeActions: { flexDirection: 'row' },
  swipeButton: { width: 82, alignItems: 'center', justifyContent: 'center' },
  swipeText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  notice: { flexDirection: 'row', gap: 8, margin: 16, backgroundColor: '#EFEFEF', borderRadius: 10, padding: 12 },
  noticeText: { flex: 1, color: '#737373', fontSize: 12, lineHeight: 17 },
});
