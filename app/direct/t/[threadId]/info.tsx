/**
 * Chat and group details — esogram://direct/t/:threadId/info
 *
 * Direct chat: profile link, nickname, mute, pin, theme, shared media, starred
 * messages, block and delete.
 * Group: photo, name, member list, add and remove people, leave group, plus the
 * same chat settings.
 */
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { submitPlatformReport } from '@/lib/api';
import { useLayout } from '@/lib/layout';
import { DM_THEMES, type DmTheme } from '@/lib/dmData';
import { themeById } from '@/data/mockThemes';
import { previewOf } from '@/lib/dm/format';
import { useDmStore } from '@/store/dmStore';
import { useProfileStore } from '@/store/profileStore';
import { useBlockMuteStore } from '@/store/blockMuteStore';
import { BlockConfirmSheet } from '@/components/BlockConfirmSheet';
import { EmptyDm, PersonAvatar, ThreadAvatar } from '@/components/dm/ui';
import { ListRow, Notice, ScreenHeader, Sheet, useNotice } from '@/components/profile/ui';
import { go, goBack, goReplace } from '@/utils/navigation';

export default function ChatInfoScreen() {
  const params = useLocalSearchParams<{ threadId?: string }>();
  const threadId = typeof params.threadId === 'string' ? params.threadId : '';
  const theme = useTheme();
  const { safeBottom } = useLayout();
  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const mutedFor = useBlockMuteStore((state) => state.mutedFor);
  const setMuteFlags = useBlockMuteStore((state) => state.setMuteFlags);

  const threads = useDmStore((state) => state.threads);
  const messages = useDmStore((state) => state.messages[threadId]) ?? [];
  const toggleMuteThread = useDmStore((state) => state.toggleMuteThread);
  const togglePinThread = useDmStore((state) => state.togglePinThread);
  const deleteThread = useDmStore((state) => state.deleteThread);
  const clearMessages = useDmStore((state) => state.clearMessages);
  const setTheme = useDmStore((state) => state.setTheme);
  const setNickname = useDmStore((state) => state.setNickname);
  const renameGroup = useDmStore((state) => state.renameGroup);
  const setGroupAvatar = useDmStore((state) => state.setGroupAvatar);
  const addMembers = useDmStore((state) => state.addMembers);
  const removeMember = useDmStore((state) => state.removeMember);
  const leaveGroup = useDmStore((state) => state.leaveGroup);
  const { notice, show } = useNotice();

  const [nameOpen, setNameOpen] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [themeOpen, setThemeOpen] = useState(false);
  const [starredOpen, setStarredOpen] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [blockOpen, setBlockOpen] = useState(false);

  const thread = useMemo(() => threads.find((item) => item.id === threadId), [threads, threadId]);
  const other = thread?.members.find((member) => member !== me) ?? '';
  const name = thread?.nickname || thread?.title || other;
  const starred = messages.filter((message) => message.starred && !message.deleted);
  const mediaCount = messages.filter((message) => message.kind === 'photo' || message.kind === 'video').length;
  const candidates = Object.values(users).filter(
    (user) => user.username !== me && !(thread?.members ?? []).includes(user.username)
  );

  if (!thread) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        <ScreenHeader title="Details" />
        <EmptyDm
          title="Conversation not found"
          actionLabel="Open inbox"
          onAction={() => go('/direct/inbox')}
        />
      </SafeAreaView>
    );
  }

  const openNameEditor = () => {
    setNameDraft(thread.title ?? '');
    setNameOpen(true);
  };

  const saveName = () => {
    if (thread.kind === 'group') renameGroup(thread.id, nameDraft);
    else setNickname(thread.id, nameDraft);
    setNameOpen(false);
    show(thread.kind === 'group' ? 'Group name updated' : 'Nickname updated');
  };

  const pickGroupPhoto = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.8,
      allowsEditing: true,
      aspect: [1, 1],
    });
    if (!result.canceled && result.assets[0]) {
      setGroupAvatar(thread.id, result.assets[0].uri);
      show('Group photo updated');
    }
  };

  const confirmDelete = () => {
    deleteThread(thread.id);
    setDeleteOpen(false);
    goBack('/direct/inbox');
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <ScreenHeader title={thread.kind === 'group' ? 'Group info' : 'Details'} />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: safeBottom + 32 }}>
        <View style={styles.head}>
          <Pressable
            onPress={thread.kind === 'group' ? () => void pickGroupPhoto() : () => go(`/profile/${other}`)}
            accessibilityRole="button"
            accessibilityLabel={thread.kind === 'group' ? 'Change group photo' : `Open ${other} profile`}>
            <ThreadAvatar thread={thread} size={86} />
            {thread.kind === 'group' ? (
              <View style={[styles.cameraBadge, { backgroundColor: theme.accent, borderColor: theme.background }]}>
                <Ionicons name="camera" size={13} color={theme.onAccent} />
              </View>
            ) : null}
          </Pressable>
          <Text style={[styles.name, { color: theme.text }]}>{name}</Text>
          <Text style={[styles.handleText, { color: theme.textMuted }]}>
            {thread.kind === 'group'
              ? `${thread.members.length} members`
              : `${users[other]?.displayName ?? other} · ${other}`}
          </Text>
          {thread.nickname ? (
            <Text style={[styles.nickname, { color: theme.textMuted }]}>Nickname set by you</Text>
          ) : null}
        </View>

        <View style={styles.group}>
          <ListRow
            title={thread.kind === 'group' ? 'Group name' : 'Nickname'}
            subtitle={thread.kind === 'group' ? thread.title : thread.nickname || 'None'}
            icon="text-outline"
            onPress={openNameEditor}
          />
          <ListRow
            title="Search in conversation"
            subtitle="Find a word in this chat"
            icon="search-outline"
            onPress={() => goReplace(`/direct/t/${thread.id}?search=1`)}
          />
          {thread.kind === 'direct' ? (
            <ListRow
              title="View profile"
              subtitle={other}
              icon="person-outline"
              onPress={() => go(`/profile/${other}`)}
            />
          ) : null}
        </View>

        {thread.kind === 'group' ? (
          <>
            <View style={styles.sectionRow}>
              <Text style={[styles.section, { color: theme.textMuted }]}>
                Members · {thread.members.length}
              </Text>
              <Pressable
                onPress={() => {
                  setSelectedMembers([]);
                  setMembersOpen(true);
                }}
                accessibilityRole="button">
                <Text style={{ color: theme.accent, fontSize: 13, fontWeight: '600' }}>Add people</Text>
              </Pressable>
            </View>
            {thread.members.map((username) => (
              <Pressable
                key={username}
                onPress={() => go(`/profile/${username}`)}
                style={[styles.memberRow, { borderBottomColor: theme.border }]}
                accessibilityRole="button"
                accessibilityLabel={`Open ${username} profile`}>
                <PersonAvatar username={username} size={44} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.memberName, { color: theme.text }]}>
                    {username}
                    {username === me ? ' (you)' : ''}
                  </Text>
                  <Text style={[styles.memberSub, { color: theme.textMuted }]}>
                    {users[username]?.displayName}
                    {thread.createdBy === username ? ' · Creator' : ''}
                  </Text>
                </View>
                {thread.createdBy === me && username !== me ? (
                  <Pressable
                    onPress={() => {
                      removeMember(thread.id, username);
                      show(`${username} removed`);
                    }}
                    style={styles.removeMember}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${username}`}>
                    <Ionicons name="close" size={18} color={theme.textMuted} />
                  </Pressable>
                ) : null}
              </Pressable>
            ))}
          </>
        ) : null}

        <Text style={[styles.section, { color: theme.textMuted }]}>Chat</Text>
        <View style={styles.group}>
          <ListRow
            title="Mute notifications"
            subtitle={thread.muted ? 'Muted' : 'On'}
            right={
              <Switch
                value={thread.muted}
                onValueChange={() => toggleMuteThread(thread.id)}
                trackColor={{ true: theme.accent, false: theme.border }}
              />
            }
          />
          {thread.kind === 'direct' ? (
            <ListRow
              title="Mute messages"
              subtitle={
                mutedFor(other)?.muteMessages
                  ? 'Muted · moves to General, no push'
                  : 'Their DMs stay in Messages with push'
              }
              right={
                <Switch
                  value={Boolean(mutedFor(other)?.muteMessages)}
                  onValueChange={(value) => {
                    setMuteFlags(other, { muteMessages: value });
                    show(value ? 'Messages muted' : 'Messages unmuted');
                  }}
                  trackColor={{ true: theme.accent, false: theme.border }}
                />
              }
            />
          ) : null}
          <ListRow
            title="Pin to inbox"
            subtitle={thread.pinned ? 'Pinned' : 'Not pinned'}
            right={
              <Switch
                value={thread.pinned}
                onValueChange={() => togglePinThread(thread.id)}
                trackColor={{ true: theme.accent, false: theme.border }}
              />
            }
          />
          <ListRow
            title="Chat theme"
            subtitle={`${DM_THEMES.find((item) => item.key === thread.theme)?.name ?? 'Default'} · shared with both of you`}
            icon="color-palette-outline"
            onPress={() => go(`/direct/t/${thread.id}/theme`)}
          />
          <ListRow
            title="Wallpaper"
            subtitle={thread.wallpaper ? 'Your own wallpaper' : 'Theme background'}
            icon="image-outline"
            onPress={() => go(`/direct/t/${thread.id}/wallpaper`)}
          />
          <ListRow
            title="Quick reaction"
            subtitle={`Double-tap sends ${thread.quickEmoji ?? themeById(thread.theme).emoji}`}
            icon="heart-outline"
            onPress={() => go(`/direct/t/${thread.id}/emoji`)}
          />
          <ListRow
            title="Shared media"
            subtitle={`${mediaCount} ${mediaCount === 1 ? 'photo or video' : 'photos and videos'}`}
            icon="images-outline"
            onPress={() => go(`/direct/t/${thread.id}/media`)}
          />
          <ListRow
            title="Starred messages"
            subtitle={`${starred.length} starred`}
            icon="star-outline"
            onPress={() => setStarredOpen(true)}
          />
          <ListRow
            title="Mark as unread"
            icon="ellipse-outline"
            onPress={() => {
              useDmStore.getState().markUnread(thread.id);
              show('Marked as unread');
            }}
          />
        </View>

        <Text style={[styles.section, { color: theme.textMuted }]}>Safety</Text>
        <View style={styles.group}>
        {thread.kind === 'direct' ? (
          <ListRow
            title={`Block ${other}`}
            subtitle="They cannot message or call you."
            destructive
            icon="ban-outline"
            onPress={() => setBlockOpen(true)}
          />
        ) : (
          <ListRow
            title="Leave group"
            subtitle="You stop getting messages from this group."
            destructive
            icon="exit-outline"
            onPress={() => {
              leaveGroup(thread.id);
              show('You left the group');
              go('/direct/inbox');
            }}
          />
        )}
        <ListRow
          title="Report"
          destructive
          icon="flag-outline"
          onPress={() => {
            if (!other) {
              show('Could not send report');
              return;
            }
            void submitPlatformReport({
              content_type: 'user',
              content_id: other,
              reason: 'other',
              details: `Reported conversation ${thread.id}`,
            })
              .then(() => show('Report sent. Thanks for telling us.'))
              .catch((error) => show(error?.message || 'Could not send report'));
          }}
        />
        <ListRow
          title="Delete chat"
          subtitle="Remove every message from your inbox."
          destructive
          icon="trash-outline"
          onPress={() => setDeleteOpen(true)}
        />
        </View>

        <Pressable
          onPress={() => go(`/direct/t/${thread.id}`)}
          style={styles.backLink}
          accessibilityRole="button">
          <Text style={{ color: theme.accent, fontWeight: '600' }}>Back to chat</Text>
        </Pressable>
      </ScrollView>

      {/* Rename / nickname */}
      <Modal visible={nameOpen} transparent animationType="slide" onRequestClose={() => setNameOpen(false)}>
        <View style={styles.sheetRoot}>
          <Pressable style={styles.backdrop} onPress={() => setNameOpen(false)} />
          <View style={[styles.sheet, { backgroundColor: theme.background, borderColor: theme.border, paddingBottom: safeBottom + 16 }]}>
            <View style={[styles.handle, { backgroundColor: theme.border }]} />
            <Text style={[styles.sheetTitle, { color: theme.text }]}>
              {thread.kind === 'group' ? 'Group name' : 'Nickname'}
            </Text>
            <Text style={[styles.sheetText, { color: theme.textMuted }]}>
              {thread.kind === 'group'
                ? 'Everyone in the group sees this name.'
                : 'Only you see this name.'}
            </Text>
            <TextInput
              value={nameDraft}
              onChangeText={setNameDraft}
              placeholder={thread.kind === 'group' ? 'Group name' : 'Nickname'}
              placeholderTextColor={theme.textMuted}
              style={[styles.input, { backgroundColor: theme.dmInput, color: theme.text }]}
              autoFocus
              maxLength={40}
            />
            <Pressable
              onPress={saveName}
              style={[styles.primary, { backgroundColor: theme.accent }]}
              accessibilityRole="button">
              <Text style={[styles.primaryText, { color: theme.onAccent }]}>Save</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Chat theme */}
      <Sheet visible={themeOpen} onClose={() => setThemeOpen(false)} title="Chat theme">
        {DM_THEMES.map((item) => (
          <Pressable
            key={item.key}
            onPress={() => {
              setTheme(thread.id, item.key as DmTheme);
              setThemeOpen(false);
            }}
            style={[styles.themeRow, { borderBottomColor: theme.border }]}
            accessibilityRole="button"
            accessibilityLabel={`${item.name} theme`}>
            <View style={[styles.swatch, { backgroundColor: item.bubble }]} />
            <Text style={[styles.themeName, { color: theme.text }]}>{item.name}</Text>
            {thread.theme === item.key ? (
              <Ionicons name="checkmark" size={22} color={theme.accent} />
            ) : null}
          </Pressable>
        ))}
        <View style={styles.previewWrap}>
          <View style={[styles.previewBubble, { backgroundColor: theme.dmOtherBubble }]}>
            <Text style={{ color: theme.dmOtherText }}>See you there?</Text>
          </View>
          <View
            style={[
              styles.previewBubble,
              styles.previewMine,
              {
                backgroundColor:
                  DM_THEMES.find((item) => item.key === thread.theme)?.bubble ?? theme.dmOwnBubble,
              },
            ]}>
            <Text style={{ color: '#FFFFFF' }}>Would not miss it.</Text>
          </View>
        </View>
      </Sheet>

      {/* Starred messages */}
      <Sheet visible={starredOpen} onClose={() => setStarredOpen(false)} title="Starred messages">
        {starred.length === 0 ? (
          <EmptyDm title="No starred messages" text="Long-press a message and choose Star." />
        ) : (
          starred.map((message) => (
            <ListRow
              key={message.id}
              title={previewOf(message, message.senderId === me)}
              subtitle={new Date(message.createdAt).toLocaleString()}
              icon="star"
              onPress={() => {
                setStarredOpen(false);
                go(`/direct/t/${thread.id}`);
              }}
            />
          ))
        )}
      </Sheet>

      {/* Add members */}
      <Sheet visible={membersOpen} onClose={() => setMembersOpen(false)} title="Add people">
        {candidates.map((user) => {
          const active = selectedMembers.includes(user.username);
          return (
            <ListRow
              key={user.username}
              title={user.username}
              subtitle={user.displayName}
              icon={active ? 'checkmark-circle' : 'ellipse-outline'}
              onPress={() =>
                setSelectedMembers((current) =>
                  current.includes(user.username)
                    ? current.filter((item) => item !== user.username)
                    : [...current, user.username]
                )
              }
            />
          );
        })}
        {candidates.length === 0 ? <EmptyDm title="Everyone is already in the group" /> : null}
        <Pressable
          onPress={() => {
            if (selectedMembers.length === 0) {
              show('Pick at least one person');
              return;
            }
            addMembers(thread.id, selectedMembers);
            setMembersOpen(false);
            setSelectedMembers([]);
            show('People added');
          }}
          style={[styles.primary, { backgroundColor: theme.accent }]}
          accessibilityRole="button">
          <Text style={[styles.primaryText, { color: theme.onAccent }]}>Add</Text>
        </Pressable>
      </Sheet>

      {/* Delete confirmation */}
      <Sheet visible={deleteOpen} onClose={() => setDeleteOpen(false)} title="Delete chat?">
        <Text style={[styles.sheetText, { color: theme.textMuted, paddingVertical: 8 }]}>
          This removes the conversation from your inbox on this device. The other person keeps their
          copy.
        </Text>
        <ListRow
          title="Delete and leave"
          destructive
          icon="trash-outline"
          onPress={confirmDelete}
        />
        <ListRow
          title="Clear messages only"
          icon="close-circle-outline"
          onPress={() => {
            clearMessages(thread.id);
            setDeleteOpen(false);
            show('Messages cleared');
          }}
        />
        <ListRow title="Cancel" onPress={() => setDeleteOpen(false)} />
      </Sheet>

      <BlockConfirmSheet
        visible={blockOpen}
        username={other}
        onClose={() => setBlockOpen(false)}
        onBlocked={() => {
          deleteThread(thread.id);
          show('Blocked');
          go('/direct/inbox');
        }}
      />

      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  head: { alignItems: 'center', paddingTop: 20, paddingBottom: 14, gap: 5 },
  name: { fontSize: 20, fontWeight: '700', marginTop: 8 },
  handleText: { fontSize: 13 },
  nickname: { fontSize: 11 },
  cameraBadge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 4,
  },
  section: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    paddingHorizontal: 16,
    paddingTop: 20,
    paddingBottom: 4,
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 58,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  group: { paddingHorizontal: 16 },
  memberName: { fontSize: 14, fontWeight: '600' },
  memberSub: { fontSize: 12, marginTop: 2 },
  removeMember: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  backLink: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: 10 },
  sheetRoot: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: {
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
    paddingHorizontal: 16,
  },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, marginBottom: 12 },
  sheetTitle: { fontSize: 17, fontWeight: '700', textAlign: 'center' },
  sheetText: { fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 4 },
  input: { borderRadius: 12, paddingHorizontal: 14, minHeight: 48, fontSize: 15, marginTop: 12 },
  primary: { minHeight: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginTop: 14, marginBottom: 8 },
  primaryText: { fontSize: 14, fontWeight: '700' },
  themeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  swatch: { width: 28, height: 28, borderRadius: 14 },
  themeName: { flex: 1, fontSize: 15 },
  previewWrap: { gap: 8, paddingVertical: 16 },
  previewBubble: { borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10, alignSelf: 'flex-start' },
  previewMine: { alignSelf: 'flex-end', borderBottomRightRadius: 4 },
});
