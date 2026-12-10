/**
 * One conversation — instaclone://direct/t/:threadId
 *
 * This screen owns everything you can do inside a thread:
 *   send text, photo, camera photo, voice note, post, reel, location, profile
 *   reply, react, copy, forward, pin, star, edit, unsend, delete, report
 *   search in the conversation
 *   audio call, video call, group or chat details, shared media
 *
 * The bubbles, time labels and seen avatar follow the DM design rules in
 * `components/dm/MessageBubble.tsx`.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import type { DmMessage } from '@/lib/dmData';
import { dayLabel, previewOf, sameDay } from '@/lib/dm/format';
import { useDmStore } from '@/store/dmStore';
import { useProfileStore } from '@/store/profileStore';
import { ChatHeader } from '@/components/dm/ChatHeader';
import { Composer } from '@/components/dm/Composer';
import { MessageActions } from '@/components/dm/MessageActions';
import { MessageBubble } from '@/components/dm/MessageBubble';
import { EmptyDm, ThreadAvatar } from '@/components/dm/ui';
import { ListRow, Notice, Sheet, useNotice } from '@/components/profile/ui';
import { go, goBack } from '@/utils/navigation';
import { emitTyping, isOnline } from '@/lib/dm/realtime';

type Row =
  | { type: 'date'; key: string; label: string }
  | {
      type: 'message';
      key: string;
      message: DmMessage;
      mine: boolean;
      showTail: boolean;
      showAvatar: boolean;
      gap: number;
      seenBy?: string;
      replyTo?: DmMessage;
    };

const PLACES = [
  { id: 'lisbon', name: 'Lisbon, Portugal' },
  { id: 'kyoto', name: 'Kyoto, Japan' },
  { id: 'madeira', name: 'Madeira, Portugal' },
  { id: 'algarve', name: 'Algarve, Portugal' },
  { id: 'evora', name: 'Évora, Portugal' },
];

export default function ChatScreen() {
  const params = useLocalSearchParams<{ threadId?: string }>();
  const threadId = typeof params.threadId === 'string' ? params.threadId : '';
  const theme = useTheme();
  const { safeBottom } = useLayout();
  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const posts = useProfileStore((state) => state.posts);
  const reels = useProfileStore((state) => state.reels);
  const following = useProfileStore((state) => state.following);

  const threads = useDmStore((state) => state.threads);
  const storedMessages = useDmStore((state) => state.messages[threadId]);
  const messages = useMemo(() => storedMessages ?? [], [storedMessages]);
  const typing = useDmStore((state) => state.typing[threadId]) ?? [];
  const definitions = useDmStore((state) => state.drafts[threadId]) ?? '';
  const send = useDmStore((state) => state.send);
  const retry = useDmStore((state) => state.retry);
  const setDraft = useDmStore((state) => state.setDraft);
  const setActiveThread = useDmStore((state) => state.setActiveThread);
  const toggleReaction = useDmStore((state) => state.toggleReaction);
  const togglePinMessage = useDmStore((state) => state.togglePinMessage);
  const toggleStar = useDmStore((state) => state.toggleStar);
  const editMessage = useDmStore((state) => state.editMessage);
  const unsendMessage = useDmStore((state) => state.unsendMessage);
  const deleteMessage = useDmStore((state) => state.deleteMessage);
  const forward = useDmStore((state) => state.forward);
  const acceptRequest = useDmStore((state) => state.acceptRequest);
  const declineRequest = useDmStore((state) => state.declineRequest);

  const { notice, show } = useNotice();
  const listRef = useRef<FlatList<Row>>(null);

  const [text, setText] = useState(definitions);
  const [replyTo, setReplyTo] = useState<DmMessage | null>(null);
  const [actionsFor, setActionsFor] = useState<DmMessage | null>(null);
  const [attachOpen, setAttachOpen] = useState(false);
  const [postPicker, setPostPicker] = useState<'post' | 'reel' | null>(null);
  const [profilePicker, setProfilePicker] = useState(false);
  const [locationPicker, setLocationPicker] = useState(false);
  const [forwardFor, setForwardFor] = useState<DmMessage | null>(null);
  const [forwardTo, setForwardTo] = useState<string[]>([]);
  const [editFor, setEditFor] = useState<DmMessage | null>(null);
  const [editText, setEditText] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const thread = useMemo(() => threads.find((item) => item.id === threadId), [threads, threadId]);
  const other = thread?.kind === 'direct' ? thread.members.find((member) => member !== me) : undefined;
  const name = thread?.nickname || thread?.title || other || 'Conversation';
  const online = Boolean(other && isOnline(other));
  const themeColor = useMemo(() => {
    switch (thread?.theme) {
      case 'midnight':
        return '#1F2A44';
      case 'sunset':
        return '#F27A5E';
      case 'mint':
        return '#3FB68B';
      case 'love':
        return '#E0527E';
      default:
        return theme.dmOwnBubble;
    }
  }, [thread?.theme, theme.dmOwnBubble]);

  useFocusEffect(
    useCallback(() => {
      if (!threadId) return undefined;
      setActiveThread(threadId);
      return () => setActiveThread(null);
    }, [threadId, setActiveThread])
  );

  const rows = useMemo<Row[]>(() => {
    const result: Row[] = [];
    // The reader avatar sits under the last message they have seen.
    let seenIndex = -1;
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      if (messages[index].senderId === me && messages[index].status === 'seen') {
        seenIndex = index;
        break;
      }
    }
    messages.forEach((message, index) => {
      const previous = messages[index - 1];
      const next = messages[index + 1];
      if (!previous || !sameDay(previous.createdAt, message.createdAt)) {
        result.push({
          type: 'date',
          key: `date-${message.id}`,
          label: dayLabel(message.createdAt),
        });
      }
      const mine = message.senderId === me;
      const newGroup =
        !previous || previous.senderId !== message.senderId || !sameDay(previous.createdAt, message.createdAt);
      const showTail = !next || next.senderId !== message.senderId || !sameDay(next.createdAt, message.createdAt);
      result.push({
        type: 'message',
        key: message.id,
        message,
        mine,
        showTail,
        showAvatar: !mine && showTail,
        gap: newGroup ? 12 : 4,
        seenBy: mine && index === seenIndex && thread?.kind === 'direct' ? other : undefined,
        replyTo: message.replyToId ? messages.find((item) => item.id === message.replyToId) : undefined,
      });
    });
    return result;
  }, [messages, me, other, thread?.kind]);

  const pinned = useMemo(() => messages.find((message) => message.pinned && !message.deleted), [messages]);
  const myReaction = actionsFor
    ? Object.keys(actionsFor.reactions).find((emoji) => actionsFor.reactions[emoji].includes(me))
    : undefined;

  const scrollToEnd = useCallback((animated = true) => {
    requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated }));
  }, []);

  const scrollToMessage = useCallback(
    (messageId: string) => {
      const index = rows.findIndex((row) => row.type === 'message' && row.message.id === messageId);
      if (index < 0) return;
      listRef.current?.scrollToIndex({
        index,
        animated: true,
        viewPosition: 0.5,
      });
    },
    [rows]
  );

  const notifyTyping = () => {
    emitTyping(threadId, true);
    if (typingTimer.current) clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => {
      if (threadId) emitTyping(threadId, false);
    }, 1400);
  };

  const sendText = () => {
    const body = text.trim();
    if (!body) return;
    const id = send(threadId, { kind: 'text', text: body, replyToId: replyTo?.id });
    if (!id) {
      show('Could not send the message.');
      return;
    }
    setText('');
    setDraft(threadId, '');
    setReplyTo(null);
    emitTyping(threadId, false);
    scrollToEnd();
  };

  const sendFromPicker = (payload: Parameters<typeof send>[1]) => {
    send(threadId, payload);
    scrollToEnd();
  };

  const pickPhoto = async (camera: boolean) => {
    try {
      const result = camera
        ? await ImagePicker.launchCameraAsync({ quality: 0.85 })
        : await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images', 'videos'],
            quality: 0.85,
            allowsEditing: false,
          });
      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      const isVideo = asset.type === 'video';
      sendFromPicker({
        kind: isVideo ? 'video' : 'photo',
        media: asset.uri,
        durationMs: asset.duration ? asset.duration * 1000 : undefined,
      });
    } catch {
      show(camera ? 'Could not open the camera.' : 'Could not open your photos.');
    }
  };

  const copyMessage = async (message: DmMessage) => {
    const value = message.text?.trim() || previewOf(message);
    await Clipboard.setStringAsync(value);
    show('Copied');
  };

  if (!thread) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        <EmptyDm
          title="Conversation not found"
          text="This link does not point to a conversation any more."
          actionLabel="Open inbox"
          onAction={() => go('/direct/inbox')}
        />
      </SafeAreaView>
    );
  }

  const subtitle = typing.length
    ? `${typing.join(', ')} typing…`
    : thread.kind === 'group'
      ? `${thread.members.length} members`
      : online
        ? 'Active now'
        : users[other ?? '']?.displayName ?? 'Message';

  const searchResults = searchTerm.trim()
    ? messages.filter((message) =>
        previewOf(message).toLowerCase().includes(searchTerm.trim().toLowerCase())
      )
    : [];

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <ChatHeader
        thread={thread}
        name={name}
        subtitle={subtitle}
        online={online}
        onBack={() => goBack('/direct/inbox')}
        onSearch={() => setSearchOpen(true)}
        onAudioCall={() => go(`/direct/t/${thread.id}/call/audio`)}
        onVideoCall={() => go(`/direct/t/${thread.id}/call/video`)}
        onOpenInfo={() => go(`/direct/t/${thread.id}/info`)}
        callsEnabled={!thread.request}
      />

      {pinned ? (
        <Pressable
          onPress={() => scrollToMessage(pinned.id)}
          style={[styles.pinned, { backgroundColor: theme.surface, borderBottomColor: theme.border }]}
          accessibilityRole="button"
          accessibilityLabel="Pinned message">
          <Ionicons name="pin" size={14} color={theme.text} />
          <Text style={[styles.pinnedText, { color: theme.text }]} numberOfLines={1}>
            {previewOf(pinned, pinned.senderId === me)}
          </Text>
          <Text style={[styles.pinnedLabel, { color: theme.textMuted }]}>Pinned</Text>
        </Pressable>
      ) : null}

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <FlatList
          ref={listRef}
          data={rows}
          keyExtractor={(row) => row.key}
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingTop: 10, paddingBottom: 6 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          onContentSizeChange={() => scrollToEnd(false)}
          onScrollToIndexFailed={({ averageItemLength, index }) => {
            listRef.current?.scrollToOffset({ offset: averageItemLength * index, animated: true });
          }}
          ListEmptyComponent={
            <View style={[styles.emptyChat, { paddingHorizontal: 30 }]}>
              <ThreadAvatar thread={thread} size={84} />
              <Text style={[styles.emptyName, { color: theme.text }]}>{name}</Text>
              <Text style={[styles.emptyText, { color: theme.textMuted }]}>
                {thread.kind === 'group'
                  ? `You and ${thread.members.length - 1} others. Say hello.`
                  : `This is the start of your conversation with ${name}.`}
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            if (item.type === 'date') {
              return (
                <View style={styles.dateRow}>
                  <View style={[styles.dateLine, { backgroundColor: theme.border }]} />
                  <Text style={[styles.dateLabel, { color: theme.textMuted }]}>{item.label}</Text>
                  <View style={[styles.dateLine, { backgroundColor: theme.border }]} />
                </View>
              );
            }
            return (
              <View style={{ marginTop: item.gap }}>
                <MessageBubble
                  message={item.message}
                  mine={item.mine}
                  showTail={item.showTail}
                  showAvatar={item.showAvatar}
                  bubbleColor={themeColor}
                  seenBy={item.seenBy}
                  replyTo={item.replyTo}
                  onLongPress={setActionsFor}
                  onDoubleTap={(message) => toggleReaction(thread.id, message.id, '❤️')}
                  onSwipeReply={(message) => setReplyTo(message)}
                  onRetry={(message) => retry(thread.id, message.id)}
                />
              </View>
            );
          }}
          ListFooterComponent={
            typing.length ? (
              <View style={styles.typingRow}>
                <View style={[styles.typingBubble, { backgroundColor: theme.dmOtherBubble }]}>
                  <View style={styles.typingDots}>
                    {[0, 1, 2].map((dot) => (
                      <View key={dot} style={[styles.typingDot, { backgroundColor: theme.dmOtherText }]} />
                    ))}
                  </View>
                </View>
                <Text style={[styles.typingText, { color: theme.textMuted }]}>
                  {typing.join(', ')} typing…
                </Text>
              </View>
            ) : null
          }
        />

        {thread.request ? (
          <View
            style={[
              styles.requestBar,
              { backgroundColor: theme.surface, borderTopColor: theme.border, paddingBottom: safeBottom + 8 },
            ]}>
            <Ionicons name="mail-unread-outline" size={18} color={theme.textMuted} />
            <Text style={[styles.requestText, { color: theme.textMuted }]}>
              Accept this request to reply.
            </Text>
            <Pressable
              onPress={() => {
                declineRequest(thread.id);
                goBack('/direct/requests');
              }}
              style={styles.requestAction}
              accessibilityRole="button"
              accessibilityLabel="Delete request">
              <Text style={{ color: theme.danger, fontWeight: '600' }}>Delete</Text>
            </Pressable>
            <Pressable
              onPress={() => acceptRequest(thread.id)}
              style={[styles.requestAccept, { backgroundColor: theme.accent }]}
              accessibilityRole="button"
              accessibilityLabel="Accept request">
              <Text style={{ color: theme.onAccent, fontWeight: '700' }}>Accept</Text>
            </Pressable>
          </View>
        ) : (
        <View style={{ paddingBottom: safeBottom }}>
          <Composer
            value={text}
            onChangeText={(value) => {
              setText(value);
              setDraft(threadId, value);
            }}
            onSend={sendText}
            onPickPhoto={() => void pickPhoto(false)}
            onPickCamera={() => void pickPhoto(true)}
            onAttach={() => setAttachOpen(true)}
            onSendVoice={(uri, durationMs) =>
              sendFromPicker({ kind: 'voice', media: uri, durationMs })
            }
            replyingTo={replyTo}
            onCancelReply={() => setReplyTo(null)}
            onNotice={show}
            onTyping={notifyTyping}
          />
        </View>
        )}
      </KeyboardAvoidingView>

      {/* Long-press actions */}
      <MessageActions
        visible={Boolean(actionsFor)}
        message={actionsFor}
        mine={actionsFor?.senderId === me}
        myReaction={myReaction}
        onClose={() => setActionsFor(null)}
        onReact={(emoji) => {
          if (actionsFor) toggleReaction(thread.id, actionsFor.id, emoji);
          setActionsFor(null);
        }}
        onReply={() => {
          if (actionsFor) setReplyTo(actionsFor);
        }}
        onCopy={() => {
          if (actionsFor) void copyMessage(actionsFor);
        }}
        onForward={() => {
          if (!actionsFor) return;
          setForwardFor(actionsFor);
          setForwardTo([]);
        }}
        onPin={() => {
          if (!actionsFor) return;
          togglePinMessage(thread.id, actionsFor.id);
          show(actionsFor.pinned ? 'Unpinned' : 'Pinned to conversation');
        }}
        onStar={() => {
          if (!actionsFor) return;
          toggleStar(thread.id, actionsFor.id);
          show(actionsFor.starred ? 'Star removed' : 'Starred');
        }}
        onEdit={() => {
          if (!actionsFor) return;
          setEditFor(actionsFor);
          setEditText(actionsFor.text ?? '');
        }}
        onUnsend={() => {
          if (actionsFor) unsendMessage(thread.id, actionsFor.id);
        }}
        onDelete={() => {
          if (actionsFor) deleteMessage(thread.id, actionsFor.id);
        }}
        onReport={() => show('Report sent')}
      />

      {/* Attachment options */}
      <Sheet visible={attachOpen} onClose={() => setAttachOpen(false)} title="Send">
        <ListRow title="Photos" icon="images-outline" onPress={() => { setAttachOpen(false); void pickPhoto(false); }} />
        <ListRow title="Camera" icon="camera-outline" onPress={() => { setAttachOpen(false); void pickPhoto(true); }} />
        <ListRow title="Share a post" icon="grid-outline" onPress={() => { setAttachOpen(false); setPostPicker('post'); }} />
        <ListRow title="Share a reel" icon="film-outline" onPress={() => { setAttachOpen(false); setPostPicker('reel'); }} />
        <ListRow title="Location" icon="location-outline" onPress={() => { setAttachOpen(false); setLocationPicker(true); }} />
        <ListRow title="Profile" icon="person-circle-outline" onPress={() => { setAttachOpen(false); setProfilePicker(true); }} />
      </Sheet>

      {/* Share a post or reel */}
      <Sheet
        visible={Boolean(postPicker)}
        onClose={() => setPostPicker(null)}
        title={postPicker === 'post' ? 'Share a post' : 'Share a reel'}>
        {(postPicker === 'post'
          ? posts.filter((post) => post.username === me)
          : reels.filter((reel) => reel.username === me)
        ).map((item) => (
          <ListRow
            key={item.id}
            title={item.caption || (postPicker === 'post' ? 'Post' : 'Reel')}
            subtitle={'locationName' in item ? item.locationName : ''}
            icon={postPicker === 'post' ? 'grid-outline' : 'film-outline'}
            onPress={() => {
              if (postPicker === 'post') sendFromPicker({ kind: 'post', postId: item.id });
              else sendFromPicker({ kind: 'reel', reelId: item.id });
              setPostPicker(null);
            }}
          />
        ))}
        {(postPicker === 'post' ? posts.filter((post) => post.username === me) : reels.filter((reel) => reel.username === me)).length === 0 ? (
          <EmptyDm title="Nothing to share yet" text="Create a post first, then send it here." />
        ) : null}
      </Sheet>

      {/* Share a profile */}
      <Sheet visible={profilePicker} onClose={() => setProfilePicker(false)} title="Share a profile">
        {(following[me] ?? []).map((username) => (
          <ListRow
            key={username}
            title={username}
            subtitle={users[username]?.displayName}
            icon="person-outline"
            onPress={() => {
              sendFromPicker({ kind: 'profile', username });
              setProfilePicker(false);
            }}
          />
        ))}
        {(following[me] ?? []).length === 0 ? <EmptyDm title="Follow people first" /> : null}
      </Sheet>

      {/* Share a location */}
      <Sheet visible={locationPicker} onClose={() => setLocationPicker(false)} title="Send a location">
        {PLACES.map((place) => (
          <ListRow
            key={place.id}
            title={place.name}
            icon="location-outline"
            onPress={() => {
              sendFromPicker({
                kind: 'location',
                locationId: place.id,
                locationName: place.name,
              });
              setLocationPicker(false);
            }}
          />
        ))}
      </Sheet>

      {/* Forward */}
      <Sheet
        visible={Boolean(forwardFor)}
        onClose={() => setForwardFor(null)}
        title="Forward to">
        {threads
          .filter((item) => item.id !== thread.id && !item.request)
          .map((item) => {
            const target = item.nickname || item.title || item.members.find((member) => member !== me);
            const selected = forwardTo.includes(item.id);
            return (
              <ListRow
                key={item.id}
                title={target || 'Conversation'}
                icon={selected ? 'checkmark-circle' : 'ellipse-outline'}
                onPress={() =>
                  setForwardTo((current) =>
                    current.includes(item.id)
                      ? current.filter((id) => id !== item.id)
                      : [...current, item.id]
                  )
                }
              />
            );
          })}
        <Pressable
          onPress={() => {
            if (!forwardFor || forwardTo.length === 0) {
              show('Pick a conversation first');
              return;
            }
            forward(forwardFor.id, thread.id, forwardTo);
            setForwardFor(null);
            setForwardTo([]);
            show('Forwarded');
          }}
          style={[styles.primary, { backgroundColor: theme.accent }]}
          accessibilityRole="button">
          <Text style={[styles.primaryText, { color: theme.onAccent }]}>Send</Text>
        </Pressable>
      </Sheet>

      {/* Edit a message */}
      <Modal visible={Boolean(editFor)} transparent animationType="slide" onRequestClose={() => setEditFor(null)}>
        <View style={styles.sheetRoot}>
          <Pressable style={styles.backdrop} onPress={() => setEditFor(null)} />
          <View style={[styles.sheet, { backgroundColor: theme.background, borderColor: theme.border, paddingBottom: safeBottom + 16 }]}>
            <View style={[styles.handle, { backgroundColor: theme.border }]} />
            <Text style={[styles.sheetTitle, { color: theme.text }]}>Edit message</Text>
            <TextInput
              value={editText}
              onChangeText={setEditText}
              style={[styles.editInput, { backgroundColor: theme.dmInput, color: theme.text }]}
              multiline
              autoFocus
            />
            <Pressable
              onPress={() => {
                if (editFor) editMessage(thread.id, editFor.id, editText);
                setEditFor(null);
              }}
              style={[styles.primary, { backgroundColor: theme.accent }]}
              accessibilityRole="button">
              <Text style={[styles.primaryText, { color: theme.onAccent }]}>Save</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Search in conversation */}
      <Sheet visible={searchOpen} onClose={() => setSearchOpen(false)} title="Search in conversation">
        <View style={[styles.searchBox, { backgroundColor: theme.dmInput }]}>
          <Ionicons name="search" size={18} color={theme.textMuted} />
          <TextInput
            value={searchTerm}
            onChangeText={setSearchTerm}
            placeholder="Search messages"
            placeholderTextColor={theme.textMuted}
            style={[styles.searchInput, { color: theme.text }]}
            autoFocus
          />
        </View>
        {searchTerm.trim() ? (
          searchResults.length ? (
            searchResults.map((message) => (
              <ListRow
                key={message.id}
                title={previewOf(message, message.senderId === me)}
                subtitle={new Date(message.createdAt).toLocaleString()}
                icon="chatbubble-outline"
                onPress={() => {
                  setSearchOpen(false);
                  setTimeout(() => scrollToMessage(message.id), 250);
                }}
              />
            ))
          ) : (
            <EmptyDm title="No messages found" />
          )
        ) : (
          <Text style={[styles.searchHint, { color: theme.textMuted }]}>
            Type a word to find it in this conversation.
          </Text>
        )}
      </Sheet>

      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pinned: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  pinnedText: { flex: 1, fontSize: 12, fontWeight: '600' },
  pinnedLabel: { fontSize: 11 },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 24,
    paddingVertical: 14,
  },
  dateLine: { flex: 1, height: StyleSheet.hairlineWidth },
  dateLabel: { fontSize: 12, fontWeight: '700' },
  emptyChat: { alignItems: 'center', paddingTop: 70, gap: 8 },
  emptyName: { fontSize: 20, fontWeight: '700', marginTop: 8 },
  emptyText: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  typingRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingTop: 8 },
  typingBubble: { borderRadius: 18, paddingHorizontal: 14, paddingVertical: 12 },
  typingDots: { flexDirection: 'row', gap: 4 },
  typingDot: { width: 6, height: 6, borderRadius: 3, opacity: 0.55 },
  typingText: { fontSize: 11 },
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
  sheetTitle: { fontSize: 16, fontWeight: '700', textAlign: 'center', marginBottom: 10 },
  editInput: { borderRadius: 12, padding: 12, fontSize: 15, minHeight: 90, textAlignVertical: 'top' },
  primary: { minHeight: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginTop: 12, marginBottom: 8 },
  primaryText: { fontSize: 14, fontWeight: '700' },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 10, paddingHorizontal: 12, height: 44 },
  searchInput: { flex: 1, fontSize: 15 },
  searchHint: { fontSize: 13, paddingVertical: 18, textAlign: 'center' },
  requestBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  requestText: { flex: 1, fontSize: 12 },
  requestAction: { paddingHorizontal: 8, paddingVertical: 8 },
  requestAccept: { borderRadius: 8, paddingHorizontal: 16, paddingVertical: 9 },
});
