/**
 * Report wizard — /report/:type/:id
 *
 * Deep links:
 *   esogram://report/post/123
 *   esogram://report/user/maya.films
 *   esogram://report/comment/456
 *   esogram://report/reel/789
 *   esogram://report/story/maya.films
 *   https://esogram.app/report/post/123
 *
 * Three steps, one decision each, so the person is never asked eight things at
 * once:
 *   1. what is wrong      (reason)
 *   2. how it applies     (sub-reason, depends on the reason and the type)
 *   3. details + extras   (text, screenshot, block and mute)
 * Then POST /report, a thank-you toast, and the content is hidden for you.
 * A reported account gets one last sheet: Block, Mute, Unfollow, Done.
 */
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  REPORT_REASONS,
  REPORT_TYPES,
  REPORT_TYPE_LABEL,
  subReasonsFor,
  type ReportReason,
  type ReportType,
} from '@/lib/mockSafety';
import { useFeedStore } from '@/store/feedStore';
import { useCommentStore } from '@/store/commentStore';
import { useProfileStore } from '@/store/profileStore';
import { useSafetyStore } from '@/store/safetyStore';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { ListRow, Notice, PrimaryButton, Sheet, useNotice } from '@/components/profile/ui';
import { go, goBack } from '@/utils/navigation';
import { confirm } from '@/utils/confirm';

const STEP_TITLES = ['What are you reporting?', 'Why is this?', 'Tell us more'];

export default function ReportWizardScreen() {
  const { type: rawType, id: rawId } = useLocalSearchParams<{ type?: string; id?: string }>();
  const type = (REPORT_TYPES.includes(rawType as ReportType) ? rawType : null) as ReportType | null;
  const targetId = typeof rawId === 'string' ? rawId : '';

  const theme = useTheme();
  const { contentMax } = useLayout();
  const { notice, show } = useNotice(2600);

  const [step, setStep] = useState(0);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [subReason, setSubReason] = useState('');
  const [details, setDetails] = useState('');
  const [screenshot, setScreenshot] = useState<string | null>(null);
  const [blockNow, setBlockNow] = useState(false);
  const [muteNow, setMuteNow] = useState(false);
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState<null | { username: string }>(null);
  const [blockSheet, setBlockSheet] = useState(false);

  const posts = useProfileStore((state) => state.posts);
  const reels = useProfileStore((state) => state.reels);
  const me = useProfileStore((state) => state.me);
  const following = useProfileStore((state) => state.following);
  const profileUsers = useProfileStore((state) => state.users);
  const toggleFollow = useProfileStore((state) => state.toggleFollow);
  const comments = useCommentStore((state) => state.comments);
  const reportComment = useCommentStore((state) => state.reportComment);
  const hidePost = useFeedStore((state) => state.hidePost);
  const showFeedToast = useFeedStore((state) => state.showToast);
  const report = useSafetyStore((state) => state.report);
  const safetyBlock = useSafetyStore((state) => state.block);
  const safetyMute = useSafetyStore((state) => state.mute);

  /** The account behind the target, so Block and Mute have a real handle. */
  const targetUsername = useMemo(() => {
    if (!type) return '';
    if (type === 'user') return targetId;
    if (type === 'story') return targetId;
    if (type === 'post') return posts.find((item) => item.id === targetId)?.username ?? '';
    if (type === 'reel') return reels.find((item) => item.id === targetId)?.username ?? '';
    const comment = comments.find((item) => item.id === targetId);
    return comment?.username ?? '';
  }, [type, targetId, posts, reels, comments]);

  const subs = subReasonsFor(reason ?? undefined, type ?? 'post');
  const targetName = targetUsername ? `@${targetUsername}` : `this ${type ? REPORT_TYPE_LABEL[type] : 'item'}`;
  const canBlock = Boolean(targetUsername) && targetUsername !== me;
  const isFollowing = canBlock ? (following[me] ?? []).includes(targetUsername) : false;
  const avatar = targetUsername ? profileUsers[targetUsername]?.avatar : undefined;

  if (!type || !targetId) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        <View style={styles.missing}>
          <Ionicons name="flag-outline" size={54} color={theme.textMuted} />
          <Text style={[styles.missingTitle, { color: theme.text }]}>Nothing to report</Text>
          <Text style={[styles.missingBody, { color: theme.textMuted }]}>
            This link does not point at a post, comment, account, reel or story.
          </Text>
          <PrimaryButton label="Back" onPress={() => goBack('/settings/help')} />
        </View>
      </SafeAreaView>
    );
  }

  const back = () => {
    if (step === 0) {
      goBack('/settings/help');
      return;
    }
    setStep(step - 1);
  };

  const pickScreenshot = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        show('Allow photo access to attach a screenshot.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.6,
        allowsEditing: false,
      });
      if (!result.canceled && result.assets[0]) setScreenshot(result.assets[0].uri);
    } catch {
      show('Could not open the photo picker.');
    }
  };

  const finish = async () => {
    if (!reason) return;
    setSending(true);
    try {
      await report({
        type,
        targetId,
        reason: reason.id,
        reasonLabel: reason.label,
        subReason,
        details,
        hasScreenshot: Boolean(screenshot),
        blockNow: blockNow && canBlock,
        muteNow: muteNow && canBlock,
      });
    } catch (error) {
      setSending(false);
      show(error instanceof Error ? error.message : 'Could not send report. Try again.');
      return;
    }

    // Hide the content for you now. A report is not a block, but it removes the
    // item from your own view until the review ends.
    if (type === 'post' || type === 'reel') {
      hidePost(targetId);
    } else if (type === 'comment') {
      reportComment(targetId, 'other');
    }

    if (blockNow && canBlock) safetyBlock(targetUsername);
    if (muteNow && canBlock) safetyMute(targetUsername);

    setSending(false);

    if (type === 'user') {
      setDone({ username: targetId });
      setBlockSheet(true);
      return;
    }

    showFeedToast("Thanks, we'll review your report.");
    setTimeout(() => goBack(), 500);
  };

  const closeSheet = () => {
    setBlockSheet(false);
    setTimeout(() => goBack(), 200);
  };

  const confirmBlock = async () => {
    const ok = await confirm({
      title: `Block @${targetUsername}?`,
      message: 'They can no longer find your profile or message you. Their follow is removed.',
      confirmLabel: 'Block',
      destructive: true,
    });
    if (!ok) return;
    safetyBlock(targetUsername);
    if (isFollowing) toggleFollow(targetUsername);
    show(`@${targetUsername} blocked`);
  };

  const toggleBlockNow = (value: boolean) => {
    if (value) {
      void confirmBlock().then(() => setBlockNow(true));
      return;
    }
    setBlockNow(false);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable
          onPress={back}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel={step === 0 ? 'Close report' : 'Back a step'}>
          <Ionicons name={step === 0 ? 'close' : 'chevron-back'} size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: theme.text }]}>Report</Text>
        <View style={styles.iconButton} />
      </View>

      <View style={[styles.progress, { backgroundColor: theme.border }]}>
        <View
          style={[
            styles.progressFill,
            { width: `${((step + 1) / 3) * 100}%`, backgroundColor: theme.danger },
          ]}
        />
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.body, { maxWidth: contentMax, width: '100%', alignSelf: 'center' }]}>
        <Text style={[styles.stepCount, { color: theme.textMuted }]}>Step {step + 1} of 3</Text>
        <Text style={[styles.title, { color: theme.text }]}>{STEP_TITLES[step]}</Text>

        <View style={[styles.target, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          {avatar ? (
            <Image source={{ uri: avatar }} style={styles.targetAvatar} />
          ) : (
            <View style={[styles.targetAvatar, styles.targetIcon, { backgroundColor: theme.skeleton }]}>
              <Ionicons name="flag-outline" size={18} color={theme.textMuted} />
            </View>
          )}
          <View style={styles.targetBody}>
            <Text style={[styles.targetTitle, { color: theme.text }]} numberOfLines={1}>
              Reporting {targetName}
            </Text>
            <Text style={[styles.targetMeta, { color: theme.textMuted }]} numberOfLines={1}>
              {REPORT_TYPE_LABEL[type]} · {targetId}
            </Text>
          </View>
        </View>

        {step === 0 ? (
          <View style={styles.list}>
            {REPORT_REASONS.map((item) => (
              <Pressable
                key={item.id}
                onPress={() => {
                  setReason(item);
                  setSubReason('');
                  setStep(1);
                }}
                accessibilityRole="button"
                accessibilityLabel={item.label}
                style={({ pressed }) => [
                  styles.row,
                  { borderBottomColor: theme.border, backgroundColor: pressed ? theme.surface : 'transparent' },
                ]}>
                <View style={[styles.rowIcon, { backgroundColor: theme.surface }]}>
                  <Ionicons name={item.icon} size={18} color={theme.text} />
                </View>
                <Text style={[styles.rowLabel, { color: theme.text }]}>{item.label}</Text>
                <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
              </Pressable>
            ))}
          </View>
        ) : null}

        {step === 1 && reason ? (
          <View style={styles.list}>
            <Text style={[styles.help, { color: theme.textMuted }]}>
              You chose {reason.label.toLowerCase()}. Which one fits best?
            </Text>
            {subs.map((item) => {
              const selected = subReason === item;
              return (
                <Pressable
                  key={item}
                  onPress={() => setSubReason(item)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={item}
                  style={[styles.row, { borderBottomColor: theme.border }]}>
                  <Text style={[styles.rowLabel, { color: theme.text }]}>{item}</Text>
                  <Ionicons
                    name={selected ? 'radio-button-on' : 'radio-button-off'}
                    size={21}
                    color={selected ? theme.accent : theme.textMuted}
                  />
                </Pressable>
              );
            })}
            <View style={styles.footerRow}>
              <PrimaryButton
                label="Next"
                onPress={() => subReason && setStep(2)}
                disabled={!subReason}
              />
            </View>
          </View>
        ) : null}

        {step === 2 && reason ? (
          <View style={styles.details}>
            <View style={[styles.summary, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <Text style={[styles.summaryLabel, { color: theme.textMuted }]}>
                {reason.label} · {subReason}
              </Text>
              <Pressable onPress={() => setStep(0)} accessibilityRole="button" accessibilityLabel="Change reason">
                <Text style={[styles.summaryChange, { color: theme.accent }]}>Change</Text>
              </Pressable>
            </View>

            <Text style={[styles.label, { color: theme.textMuted }]}>Details (optional)</Text>
            <TextInput
              value={details}
              onChangeText={setDetails}
              placeholder="Add anything that helps us review this."
              placeholderTextColor={theme.textMuted}
              multiline
              maxLength={500}
              textAlignVertical="top"
              accessibilityLabel="Report details"
              style={[
                styles.textarea,
                { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            />
            <Text style={[styles.count, { color: theme.textMuted }]}>{details.length}/500</Text>

            {screenshot ? (
              <View style={styles.shotRow}>
                <Image source={{ uri: screenshot }} style={styles.shot} />
                <Pressable
                  onPress={() => setScreenshot(null)}
                  accessibilityRole="button"
                  accessibilityLabel="Remove screenshot">
                  <Ionicons name="close-circle" size={24} color={theme.textMuted} />
                </Pressable>
              </View>
            ) : (
              <PrimaryButton
                label="Add Screenshot"
                variant="secondary"
                onPress={() => void pickScreenshot()}
              />
            )}

            {canBlock ? (
              <>
                <Text style={[styles.label, { color: theme.textMuted }]}>Also</Text>
                <View style={[styles.switchRow, { borderColor: theme.border, backgroundColor: theme.surface }]}>
                  <View style={styles.switchBody}>
                    <Text style={[styles.switchTitle, { color: theme.text }]}>Block @{targetUsername}</Text>
                    <Text style={[styles.switchMeta, { color: theme.textMuted }]}>
                      They lose your follow and cannot message you.
                    </Text>
                  </View>
                  <Switch
                    value={blockNow}
                    onValueChange={toggleBlockNow}
                    accessibilityLabel="Block user"
                    trackColor={{ true: theme.danger, false: theme.border }}
                    thumbColor="#FFFFFF"
                  />
                </View>
                <View style={[styles.switchRow, { borderColor: theme.border, backgroundColor: theme.surface }]}>
                  <View style={styles.switchBody}>
                    <Text style={[styles.switchTitle, { color: theme.text }]}>Mute @{targetUsername}</Text>
                    <Text style={[styles.switchMeta, { color: theme.textMuted }]}>
                      Hide their posts, stories and notes. They are not told.
                    </Text>
                  </View>
                  <Switch
                    value={muteNow}
                    onValueChange={setMuteNow}
                    accessibilityLabel="Mute user"
                    trackColor={{ true: theme.accent, false: theme.border }}
                    thumbColor="#FFFFFF"
                  />
                </View>
              </>
            ) : null}

            <View style={styles.submit}>
              <PrimaryButton
                label={sending ? 'Sending…' : 'Submit report'}
                onPress={() => void finish()}
                disabled={sending}
              />
              <Text style={[styles.fineprint, { color: theme.textMuted }]}>
                Your report is anonymous. {targetName} will not know who reported it.
              </Text>
            </View>
          </View>
        ) : null}
      </ScrollView>

      {blockSheet ? (
        <Sheet visible onClose={closeSheet} title="Report sent">
          <Text style={[styles.sheetText, { color: theme.textMuted }]}>
            Thanks, we&apos;ll review your report of @{done?.username ?? targetId}. You can also do these now.
          </Text>
          <ListRow
            title={`Block @${done?.username ?? targetId}`}
            icon="ban-outline"
            destructive
            onPress={() => void confirmBlock()}
          />
          <ListRow
            title={`Mute @${done?.username ?? targetId}`}
            icon="notifications-off-outline"
            onPress={() => {
              safetyMute(done?.username ?? targetId);
              show('Muted');
            }}
          />
          {isFollowing ? (
            <ListRow
              title="Unfollow"
              icon="person-remove-outline"
              onPress={() => {
                toggleFollow(done?.username ?? targetId);
                show('Unfollowed');
              }}
            />
          ) : null}
          <ListRow title="Done" icon="checkmark" onPress={closeSheet} />
        </Sheet>
      ) : null}

      <Notice message={notice} />
      {!blockSheet ? (
        <Pressable
          onPress={() => go('/settings/safety')}
          accessibilityRole="link"
          style={styles.safetyLink}>
          <Text style={[styles.safetyLinkText, { color: theme.textMuted }]}>Safety Center</Text>
        </Pressable>
      ) : null}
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
    paddingHorizontal: 4,
  },
  iconButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '700' },
  progress: { height: 3 },
  progressFill: { height: 3 },
  body: { padding: 16, paddingBottom: 60 },
  stepCount: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4 },
  title: { fontSize: 24, fontWeight: '800', marginTop: 6, marginBottom: 16 },
  target: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  targetAvatar: { width: 40, height: 40, borderRadius: 20 },
  targetIcon: { alignItems: 'center', justifyContent: 'center' },
  targetBody: { flex: 1, minWidth: 0 },
  targetTitle: { fontSize: 15, fontWeight: '600' },
  targetMeta: { fontSize: 12, marginTop: 2 },
  list: { marginTop: 16 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 54,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowIcon: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  rowLabel: { flex: 1, fontSize: 16 },
  help: { fontSize: 13, lineHeight: 19, marginBottom: 8 },
  footerRow: { marginTop: 20 },
  details: { marginTop: 16, gap: 10 },
  summary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  summaryLabel: { flex: 1, fontSize: 13, fontWeight: '600' },
  summaryChange: { fontSize: 13, fontWeight: '700' },
  label: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4, marginTop: 6 },
  textarea: {
    minHeight: 120,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  count: { fontSize: 11, alignSelf: 'flex-end' },
  shotRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  shot: { width: 88, height: 88, borderRadius: 10 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  switchBody: { flex: 1, minWidth: 0 },
  switchTitle: { fontSize: 15, fontWeight: '600' },
  switchMeta: { fontSize: 12, lineHeight: 16, marginTop: 2 },
  submit: { marginTop: 18, gap: 8 },
  fineprint: { fontSize: 12, lineHeight: 17, textAlign: 'center' },
  sheetText: { fontSize: 13, lineHeight: 19, paddingVertical: 8 },
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 24 },
  missingTitle: { fontSize: 20, fontWeight: '700' },
  missingBody: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  safetyLink: { position: 'absolute', bottom: 10, alignSelf: 'center', padding: 6 },
  safetyLinkText: { fontSize: 12 },
});
