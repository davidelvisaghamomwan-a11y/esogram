/**
 * One message request — esogram://direct/requests/:threadId
 * https://esogram.app/direct/requests/123
 *
 * This is NOT the chat. A request opens here first, because the three decisions
 * (Accept, Decline, Block) are the point of the screen:
 *   Accept  -> POST /requests/:id/accept, thread moves to Primary
 *   Decline -> confirm, POST /requests/:id/decline, thread deleted, silent
 *   Block   -> confirm with the checklist, block, delete, sender sees "User not found"
 *
 * The messages are shown before the decision — a preview of what is waiting —
 * but images and video stay blurred while the request is spam, a link carries
 * its warning, and a voice note cannot play until you accept.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  Image,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { submitPlatformReport, type PlatformReportInput } from '@/lib/api';
import { useLayout } from '@/lib/layout';
import { useDmStore } from '@/store/dmStore';
import { useBlockedStore } from '@/store/blockedStore';
import { useProfileStore } from '@/store/profileStore';
import { useRequestActions } from '@/store/requestStore';
import { EmptyDm, PersonAvatar } from '@/components/dm/ui';
import { ListRow, Notice, Sheet, useNotice } from '@/components/profile/ui';
import { clockTime, duration } from '@/lib/dm/format';
import { spamReasonLabel } from '@/data/mockRequests';
import { go, goBack, goReplace } from '@/utils/navigation';
import { confirm } from '@/utils/confirm';

export default function RequestDetailScreen() {
  const params = useLocalSearchParams<{ threadId?: string }>();
  const threadId = typeof params.threadId === 'string' ? params.threadId : '';
  const theme = useTheme();
  const { safeBottom } = useLayout();
  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const blockUser = useBlockedStore((state) => state.blockUser);
  const threads = useDmStore((state) => state.threads);
  const messages = useDmStore((state) => state.messages[threadId]) ?? [];
  const actions = useRequestActions();
  const { notice, show } = useNotice();
  const [sheet, setSheet] = useState<'block' | 'report' | null>(null);

  const thread = useMemo(() => threads.find((item) => item.id === threadId), [threads, threadId]);
  const other = thread?.members.find((member) => member !== me) ?? '';
  const account = users[other];
  const spam = Boolean(thread?.spam);

  if (!thread) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        <View style={[styles.header, { borderBottomColor: theme.border }]}>
          <Pressable onPress={() => goBack('/direct/requests')} style={styles.iconButton} accessibilityLabel="Back" accessibilityRole="button">
            <Ionicons name="chevron-back" size={26} color={theme.text} />
          </Pressable>
          <Text style={[styles.headerTitle, { color: theme.text }]}>Message Request</Text>
          <View style={styles.iconButton} />
        </View>
        <EmptyDm
          title="Request not found"
          text="It may have been accepted, declined or deleted already."
          actionLabel="Back to requests"
          onAction={() => go('/direct/requests')}
        />
      </SafeAreaView>
    );
  }

  // An accepted request is a normal chat; do not show the decision screen again.
  if (!thread.request || thread.requestIncoming === false) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        <EmptyDm
          title="This request is accepted"
          text="Open the chat to keep talking."
          actionLabel="Open chat"
          onAction={() => goReplace(`/direct/t/${thread.id}`)}
        />
      </SafeAreaView>
    );
  }

  const accept = () => {
    actions.acceptRequest(thread.id);
    show('Moved to Primary');
    goReplace(`/direct/t/${thread.id}`);
  };

  const decline = async () => {
    const ok = await confirm({
      title: `Decline request from @${other}?`,
      message: 'The request and its messages are deleted. They are not told that you declined.',
      confirmLabel: 'Decline',
      destructive: true,
    });
    if (!ok) return;
    actions.declineRequest(thread.id);
    show('Declined');
    goBack('/direct/requests');
  };

  const block = async () => {
    setSheet(null);
    const ok = await confirm({
      title: `Block @${other}?`,
      message:
        `• They won't see your profile\n` +
        `• They can't message or call you\n` +
        `• They won't be notified\n` +
        `• The request is deleted`,
      confirmLabel: 'Block',
      destructive: true,
    });
    if (!ok) return;
    actions.blockRequest(thread.id, other);
    show('Blocked');
    goBack('/direct/requests');
  };

  const acceptFromBanner = () => accept();

  const reportAccount = async (reason: PlatformReportInput['reason'], details?: string) => {
    if (!other) {
      show('Could not send report');
      return false;
    }
    try {
      await submitPlatformReport({
        content_type: 'user',
        content_id: other,
        reason,
        ...(details ? { details } : {}),
      });
      return true;
    } catch (error) {
      show(error instanceof Error ? error.message : 'Could not send report');
      return false;
    }
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      {/* Header: back, who it is, block and report */}
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable
          onPress={() => goBack('/direct/requests')}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Pressable
          onPress={() => go(`/profile/${other}`)}
          style={styles.headerWho}
          accessibilityRole="button"
          accessibilityLabel={`${other} profile`}>
          <PersonAvatar username={other} size={30} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.headerTitle, { color: theme.text }]} numberOfLines={1}>
              {other}
            </Text>
            <Text style={[styles.headerSub, { color: theme.textMuted }]}>Message Request</Text>
          </View>
        </Pressable>
        <Pressable
          onPress={() => setSheet('block')}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel={`Block ${other}`}>
          <Ionicons name="ban-outline" size={22} color={theme.danger} />
        </Pressable>
        <Pressable
          onPress={() => setSheet('report')}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Report">
          <Ionicons name="flag-outline" size={21} color={theme.text} />
        </Pressable>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: safeBottom + 120 }}>
        {/* Spam warning */}
        {spam ? (
          <View style={[styles.warning, { backgroundColor: '#FFF4E5', borderColor: '#F2C078' }]}>
            <Text style={styles.warningTitle}>⚠️ This message looks like spam</Text>
            <Text style={styles.warningText}>
              {spamReasonLabel(thread.spamReason)}. Be careful with links.
            </Text>
            <View style={styles.warningActions}>
              <Pressable
                onPress={() => setSheet('block')}
                style={[styles.warningButton, { backgroundColor: '#FF3040' }]}
                accessibilityRole="button">
                <Text style={styles.warningButtonText}>Block</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  actions.unspam(thread.id);
                  show('Moved to Requests');
                }}
                style={[styles.warningButton, { backgroundColor: '#0095F6' }]}
                accessibilityRole="button">
                <Text style={styles.warningButtonText}>Not spam</Text>
              </Pressable>
              <Pressable
                onPress={() => setSheet('report')}
                style={[styles.warningButton, { backgroundColor: '#737373' }]}
                accessibilityRole="button">
                <Text style={styles.warningButtonText}>Report</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {/* Who this is */}
        <View style={styles.identity}>
          <PersonAvatar username={other} size={72} />
          <Text style={[styles.name, { color: theme.text }]}>
            {account?.displayName || thread.nickname || other}
          </Text>
          <Text style={[styles.handle, { color: theme.textMuted }]}>{other}</Text>
          <Text style={[styles.info, { color: theme.textMuted }]}>
            {other} does not follow you. They will not know you have seen this until you accept.
          </Text>
        </View>

        {/* Every message, in order */}
        <View style={{ paddingHorizontal: 16, gap: 10 }}>
          {messages.length === 0 ? (
            <Text style={[styles.empty, { color: theme.textMuted }]}>No messages in this request.</Text>
          ) : (
            messages.map((message) => {
              const link = (message.text ?? '').match(/https?:\/\/\S+/i)?.[0];
              const media = message.kind === 'photo' || message.kind === 'video' || message.kind === 'gif';
              return (
                <View
                  key={message.id}
                  style={[styles.bubble, { backgroundColor: theme.dmOtherBubble }]}>
                  {media && message.media ? (
                    <View style={{ marginBottom: 6 }}>
                      <Image
                        source={{ uri: message.media }}
                        style={styles.media}
                        blurRadius={spam ? 18 : 0}
                        resizeMode="cover"
                      />
                      {spam ? <Text style={styles.blurNote}>Blurred because this looks like spam</Text> : null}
                    </View>
                  ) : null}

                  {message.kind === 'voice' ? (
                    <View style={styles.voiceRow}>
                      <Ionicons name="lock-closed" size={14} color={theme.textMuted} />
                      <Text style={[styles.bubbleText, { color: theme.text }]}>
                        Voice message {duration(message.durationMs)}
                      </Text>
                      <Text style={[styles.locked, { color: theme.textMuted }]}>Accept to listen</Text>
                    </View>
                  ) : null}

                  {message.kind === 'post' || message.kind === 'reel' ? (
                    <Pressable
                      onPress={() => go(message.kind === 'post' ? `/post/${message.postId}` : `/reel/${message.reelId}`)}
                      style={styles.card}
                      accessibilityRole="button">
                      <Ionicons name={message.kind === 'post' ? 'grid-outline' : 'film-outline'} size={20} color={theme.text} />
                      <Text style={[styles.bubbleText, { color: theme.text }]}>
                        {message.kind === 'post' ? 'Shared a post' : 'Shared a reel'}
                      </Text>
                      <Ionicons name="chevron-forward" size={15} color={theme.textMuted} />
                    </Pressable>
                  ) : null}

                  {message.text ? (
                    <Text style={[styles.bubbleText, { color: theme.text }]}>{message.text}</Text>
                  ) : null}

                  {link ? (
                    <View style={[styles.linkWarning, { borderColor: '#F2C078' }]}>
                      <Ionicons name="warning-outline" size={13} color="#B26A00" />
                      <Text style={styles.linkWarningText}>This link may be unsafe. Open it only if you trust {other}.</Text>
                    </View>
                  ) : null}

                  <Text style={[styles.time, { color: theme.textMuted }]}>{clockTime(message.createdAt)}</Text>
                </View>
              );
            })
          )}
        </View>

        {/* Disabled reply bar */}
        <Pressable
          onPress={acceptFromBanner}
          style={[styles.replyDisabled, { backgroundColor: theme.surface, borderColor: theme.border }]}
          accessibilityRole="button"
          accessibilityLabel="Accept to reply">
          <Ionicons name="lock-closed-outline" size={15} color={theme.textMuted} />
          <Text style={[styles.replyText, { color: theme.textMuted }]}>Accept to reply</Text>
          <View style={[styles.replyAccept, { backgroundColor: theme.accent }]}>
            <Text style={{ color: theme.onAccent, fontSize: 12, fontWeight: '700' }}>Accept</Text>
          </View>
        </Pressable>

        <Text style={[styles.footnote, { color: theme.textMuted }]}>
          Messages, calls and read receipts stay off until you accept. Nothing alerts you about this
          request again.
        </Text>
      </ScrollView>

      {/* Sticky decision bar: all three always visible, Accept primary */}
      <View
        style={[
          styles.bar,
          { backgroundColor: theme.background, borderTopColor: theme.border, paddingBottom: safeBottom + 8 },
        ]}>
        <Pressable
          onPress={() => void decline()}
          style={[styles.barButton, { backgroundColor: theme.surface }]}
          accessibilityRole="button"
          accessibilityLabel="Decline request">
          <Text style={[styles.barText, { color: theme.text }]}>Decline</Text>
        </Pressable>
        <Pressable
          onPress={() => void block()}
          style={[styles.barButton, { backgroundColor: theme.danger }]}
          accessibilityRole="button"
          accessibilityLabel="Block account">
          <Text style={[styles.barText, { color: '#FFFFFF' }]}>Block</Text>
        </Pressable>
        <Pressable
          onPress={accept}
          style={[styles.barButton, { backgroundColor: theme.accent }]}
          accessibilityRole="button"
          accessibilityLabel="Accept request">
          <Text style={[styles.barText, { color: theme.onAccent }]}>Accept</Text>
        </Pressable>
      </View>

      {/* Block and report sheets */}
      <Sheet visible={Boolean(sheet)} onClose={() => setSheet(null)} title={sheet === 'report' ? 'Report' : `Block @${other}?`}>
        {sheet === 'block' ? (
          <>
            <Text style={[styles.sheetNote, { color: theme.textMuted }]}>
              • They won’t see your profile{'\n'}
              • They can’t message or call you{'\n'}
              • They won’t be notified{'\n'}
              • This request is deleted
            </Text>
            <ListRow
              title={`Block @${other}`}
              subtitle="You can undo this in Settings → Blocked"
              destructive
              icon="ban-outline"
              onPress={() => void block()}
            />
            <ListRow
              title="Block and report"
              subtitle="Blocks the account and sends a report"
              destructive
              icon="flag-outline"
              onPress={() => {
                void reportAccount('spam', 'Blocked and reported from a message request.');
                blockUser(other);
                actions.declineRequest(thread.id);
                setSheet(null);
                show('Blocked and reported');
                goBack('/direct/requests');
              }}
            />
          </>
        ) : (
          <>
            {([
              { label: 'Spam', reason: 'spam' as const },
              { label: 'Scam or fraud', reason: 'scam' as const },
              { label: 'Harassment', reason: 'harassment' as const },
              { label: 'I don’t want to see this', reason: 'other' as const },
            ]).map((item) => (
              <ListRow
                key={item.label}
                title={item.label}
                icon="flag-outline"
                onPress={async () => {
                  const sent = await reportAccount(item.reason, `Reported from a message request: ${item.label}`);
                  if (!sent) return;
                  setSheet(null);
                  const ok = await confirm({
                    title: 'Report sent',
                    message: 'Thanks. We will review this account. Block them too?',
                    confirmLabel: 'Block',
                    destructive: true,
                  });
                  if (ok) {
                    actions.blockRequest(thread.id, other);
                    show('Blocked');
                    goBack('/direct/requests');
                  } else {
                    show('Report sent');
                  }
                }}
              />
            ))}
          </>
        )}
      </Sheet>

      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 2,
  },
  iconButton: { width: 42, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerWho: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerTitle: { fontSize: 14, fontWeight: '700' },
  headerSub: { fontSize: 11, marginTop: 1 },
  warning: { margin: 16, padding: 14, borderRadius: 12, borderWidth: 1, gap: 4 },
  warningTitle: { fontSize: 14, fontWeight: '700', color: '#7A4A00' },
  warningText: { fontSize: 12, color: '#7A4A00' },
  warningActions: { flexDirection: 'row', gap: 8, marginTop: 8 },
  warningButton: { borderRadius: 8, paddingHorizontal: 14, minHeight: 32, justifyContent: 'center' },
  warningButtonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  identity: { alignItems: 'center', gap: 4, paddingHorizontal: 24, paddingBottom: 16 },
  name: { fontSize: 16, fontWeight: '700', marginTop: 6 },
  handle: { fontSize: 13 },
  info: { fontSize: 12, textAlign: 'center', lineHeight: 18, marginTop: 8 },
  bubble: { borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10, gap: 4, alignSelf: 'flex-start', maxWidth: '92%' },
  bubbleText: { fontSize: 15, lineHeight: 20 },
  media: { width: 240, height: 190, borderRadius: 10, backgroundColor: '#DBDBDB' },
  blurNote: { fontSize: 11, color: '#737373', marginTop: 4 },
  voiceRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  locked: { fontSize: 11 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  linkWarning: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 8, padding: 8, marginTop: 4 },
  linkWarningText: { flex: 1, fontSize: 11, color: '#7A4A00' },
  time: { fontSize: 10 },
  empty: { fontSize: 13, textAlign: 'center', paddingVertical: 12 },
  replyDisabled: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 18,
    padding: 10,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
  },
  replyText: { flex: 1, fontSize: 14 },
  replyAccept: { borderRadius: 16, paddingHorizontal: 14, paddingVertical: 7 },
  footnote: { fontSize: 11, lineHeight: 16, paddingHorizontal: 18, paddingTop: 12 },
  bar: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  barButton: { flex: 1, minHeight: 44, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  barText: { fontSize: 14, fontWeight: '700' },
  sheetNote: { fontSize: 13, lineHeight: 22, paddingHorizontal: 16, paddingVertical: 10 },
});
