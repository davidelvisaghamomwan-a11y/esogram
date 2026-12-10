/**
 * Message requests — instaclone://direct/requests
 *
 * A person you do not follow can send one request. It stays here, away from the
 * inbox, until you accept it. Hidden requests are one level deeper, so a spam
 * message never reaches the main list.
 */
import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { summarizeThread, useDmStore } from '@/store/dmStore';
import { EmptyDm, PersonAvatar } from '@/components/dm/ui';
import { Notice, ScreenHeader, useNotice } from '@/components/profile/ui';
import { inboxTime } from '@/lib/dm/format';
import { go, goBack } from '@/utils/navigation';

export default function RequestsScreen() {
  const theme = useTheme();
  const { gutter, safeBottom } = useLayout();
  const threads = useDmStore((state) => state.threads);
  const messages = useDmStore((state) => state.messages);
  const acceptRequest = useDmStore((state) => state.acceptRequest);
  const declineRequest = useDmStore((state) => state.declineRequest);
  const unhideRequest = useDmStore((state) => state.unhideRequest);
  const { notice, show } = useNotice();
  const [hiddenOpen, setHiddenOpen] = useState(false);

  const requests = useMemo(
    () => threads.filter((thread) => thread.request && !thread.hiddenRequest),
    [threads]
  );
  const hidden = useMemo(
    () => threads.filter((thread) => thread.request && thread.hiddenRequest),
    [threads]
  );

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <ScreenHeader title="Message requests" subtitle={`${requests.length} waiting`} />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: gutter, paddingBottom: safeBottom + 32 }}>
        <Text style={[styles.intro, { color: theme.textMuted }]}>
          People you do not follow can send one request. They cannot call you or see your read
          receipts until you accept.
        </Text>

        {requests.length === 0 ? (
          <EmptyDm
            icon="mail-open-outline"
            title="No message requests"
            text="When someone you do not follow messages you, it shows here."
          />
        ) : (
          requests.map((thread) => {
            const summary = summarizeThread({ messages }, thread);
            const other = summary.other ?? summary.name;
            return (
              <Pressable
                key={thread.id}
                onPress={() => go(`/direct/requests/${thread.id}`)}
                style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}
                accessibilityRole="button"
                accessibilityLabel={`Open request from ${summary.name}`}>
                <View style={styles.topRow}>
                  <PersonAvatar username={other} size={56} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
                      {summary.name}
                    </Text>
                    <Text style={[styles.sub, { color: theme.textMuted }]} numberOfLines={1}>
                      {other} · {inboxTime(thread.lastActivity)}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
                </View>
                <View style={styles.previewRow}>
                  <Text style={[styles.preview, { color: theme.textMuted }]} numberOfLines={2}>
                    {summary.preview}
                  </Text>
                </View>
                <View style={styles.actions}>
                  <Pressable
                    onPress={() => {
                      acceptRequest(thread.id);
                      show('Request accepted');
                      go(`/direct/t/${thread.id}`);
                    }}
                    style={[styles.accept, { backgroundColor: theme.accent }]}
                    accessibilityRole="button"
                    accessibilityLabel="Accept request">
                    <Text style={[styles.acceptText, { color: theme.onAccent }]}>Accept</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      declineRequest(thread.id);
                      show('Request deleted');
                    }}
                    style={[styles.decline, { borderColor: theme.border }]}
                    accessibilityRole="button"
                    accessibilityLabel="Delete request">
                    <Text style={[styles.declineText, { color: theme.text }]}>Delete</Text>
                  </Pressable>
                </View>
              </Pressable>
            );
          })
        )}

        {hidden.length > 0 ? (
          <>
            <Pressable
              onPress={() => setHiddenOpen((value) => !value)}
              style={[styles.hiddenRow, { borderTopColor: theme.border }]}
              accessibilityRole="button"
              accessibilityLabel="Hidden requests">
              <Ionicons name="eye-off-outline" size={20} color={theme.textMuted} />
              <Text style={[styles.hiddenText, { color: theme.text }]}>
                Hidden requests ({hidden.length})
              </Text>
              <Ionicons
                name={hiddenOpen ? 'chevron-up' : 'chevron-down'}
                size={18}
                color={theme.textMuted}
              />
            </Pressable>
            {hiddenOpen
              ? hidden.map((thread) => {
                  const summary = summarizeThread({ messages }, thread);
                  const otherName = summary.other ?? summary.name;
                  return (
                    <View
                      key={thread.id}
                      style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                      <View style={styles.topRow}>
                        <PersonAvatar username={otherName} size={48} />
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.name, { color: theme.text }]}>{summary.name}</Text>
                          <Text style={[styles.preview, { color: theme.textMuted }]} numberOfLines={2}>
                            {summary.preview}
                          </Text>
                        </View>
                      </View>
                      <View style={styles.actions}>
                        <Pressable
                          onPress={() => {
                            unhideRequest(thread.id);
                            show('Moved to requests');
                          }}
                          style={[styles.accept, { backgroundColor: theme.accent }]}
                          accessibilityRole="button">
                          <Text style={[styles.acceptText, { color: theme.onAccent }]}>Unhide</Text>
                        </Pressable>
                        <Pressable
                          onPress={() => {
                            declineRequest(thread.id);
                            show('Request deleted');
                          }}
                          style={[styles.decline, { borderColor: theme.border }]}
                          accessibilityRole="button">
                          <Text style={[styles.declineText, { color: theme.text }]}>Delete</Text>
                        </Pressable>
                      </View>
                    </View>
                  );
                })
              : null}
          </>
        ) : null}

        <Pressable
          onPress={() => go('/settings/blocked')}
          style={[styles.blockedRow, { borderTopColor: theme.border }]}
          accessibilityRole="button">
          <Ionicons name="ban-outline" size={20} color={theme.textMuted} />
          <Text style={[styles.hiddenText, { color: theme.text }]}>Blocked accounts</Text>
          <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
        </Pressable>

        <Pressable
          onPress={() => goBack('/direct/inbox')}
          style={styles.backLink}
          accessibilityRole="button">
          <Text style={{ color: theme.accent, fontWeight: '600' }}>Back to inbox</Text>
        </Pressable>
      </ScrollView>
      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  intro: { fontSize: 12, lineHeight: 18, paddingVertical: 12 },
  card: { borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, padding: 12, marginBottom: 12 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { fontSize: 14, fontWeight: '700' },
  sub: { fontSize: 12, marginTop: 2 },
  previewRow: { marginTop: 10 },
  preview: { fontSize: 13, lineHeight: 18 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 12 },
  accept: { flex: 1, minHeight: 40, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  acceptText: { fontSize: 13, fontWeight: '700' },
  decline: { flex: 1, minHeight: 40, borderRadius: 8, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  declineText: { fontSize: 13, fontWeight: '600' },
  hiddenRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 52,
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: 8,
  },
  hiddenText: { flex: 1, fontSize: 14, fontWeight: '600' },
  blockedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 52,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  backLink: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
});
