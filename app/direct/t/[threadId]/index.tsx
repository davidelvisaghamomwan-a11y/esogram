/**
 * One conversation — esogram://direct/t/:threadId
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
import { Redirect, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { submitPlatformReport } from '@/lib/api';
import { useLayout } from '@/lib/layout';
import { useKeyboardHeight } from '@/lib/hooks/useKeyboardHeight';
import type { DmMessage } from '@/lib/dmData';
import { clockTime, dayLabel, previewOf, sameDay } from '@/lib/dm/format';
import { useDmStore } from '@/store/dmStore';
import { useProfileStore } from '@/store/profileStore';
import { isCloseFriendOf } from '@/store/closeFriendsStore';
import { useBlockedStore } from '@/store/blockedStore';
import { useAccountDeleteStore } from '@/store/accountDeleteStore';
import { useSuspendedStore } from '@/store/suspendedStore';
import { guardRestrictedAction } from '@/lib/restrictedActions';
import { goneAccountLabel } from '@/data/mockDeleted';
import { ChatHeader } from '@/components/dm/ChatHeader';
import { GiftBubble } from '@/components/dm/GiftBubble';
import { SendGiftSheet } from '@/components/dm/SendGiftSheet';
import { useGiftStore } from '@/store/giftStore';
import { ActiveCallBar } from '@/components/dm/ActiveCallBar';
import { DmSidebar } from '@/components/dm/DmSidebar';
import { Composer } from '@/components/dm/Composer';
import { MessageActions } from '@/components/dm/MessageActions';
import { MessageBubble } from '@/components/dm/MessageBubble';
import { ChatBackground } from '@/components/dm/theme/ui';
import { useVoiceStore } from '@/store/voiceStore';
import { StickerPicker, type PickerTab } from '@/components/dm/StickerPicker';
import { themeById, suggestedEmoji } from '@/data/mockThemes';
import { TypingDots } from '@/components/dm/TypingDots';
import { ZoomablePhoto } from '@/components/posts/ZoomablePhoto';
import { EmptyDm, ThreadAvatar } from '@/components/dm/ui';
import { ListRow, Notice, Sheet, useNotice } from '@/components/profile/ui';
import { go, goBack } from '@/utils/navigation';
import { LIVE_DURATIONS, currentFix, liveUntil, watchFix } from '@/lib/dm/liveLocation';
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
      showStoryThumb?: boolean;
    };

const PLACES = [
  { id: 'lisbon', name: 'Lisbon, Portugal' },
  { id: 'kyoto', name: 'Kyoto, Japan' },
  { id: 'madeira', name: 'Madeira, Portugal' },
  { id: 'algarve', name: 'Algarve, Portugal' },
  { id: 'evora', name: 'Évora, Portugal' },
];

export default function ChatScreen({ archivedOverride = false }: { archivedOverride?: boolean } = {}) {
  const params = useLocalSearchParams<{
    threadId?: string;
    noteReply?: string;
    noteUser?: string;
    noteId?: string;
    callReply?: string;
    /** esogram://direct/t/123?replyTo=456 opens with 456 quoted. */
    replyTo?: string;
    /** /direct/t/123?archived=true shows the archived banner. */
    archived?: string;
    /** /direct/t/123?record=true starts a voice recording on open. */
    record?: string;
    /** /direct/t/123?picker=stickers opens the picker on that tab. */
    picker?: string;
    /** /direct/t/123?search=1 opens search, sent from Chat Details. */
    search?: string;
    /** /direct/t/123?thankGift=:giftId marks the gift thanked on the first send. */
    thankGift?: string;
  }>();
  const routeThreadId = typeof params.threadId === 'string' ? params.threadId : '';
  const theme = useTheme();
  const { safeBottom, tablet } = useLayout();
  const me = useProfileStore((state) => state.me);
  const keyboardHeight = useKeyboardHeight();
  const users = useProfileStore((state) => state.users);
  const posts = useProfileStore((state) => state.posts);
  const reels = useProfileStore((state) => state.reels);
  const following = useProfileStore((state) => state.following);
  const blockedUsers = useBlockedStore((state) => state.entries);
  const blockedByOthers = useBlockedStore((state) => state.hasBlockedMe);
  const goneAccounts = useAccountDeleteStore((state) => state.gone);

  const threads = useDmStore((state) => state.threads);
  // A link can carry the Worker id while this device still uses its local chat id.
  const threadId = useMemo(() =>
    threads.find((item) => item.id === routeThreadId)?.id ??
    threads.find((item) => item.serverId === routeThreadId)?.id ??
    routeThreadId,
    [threads, routeThreadId]
  );
  const storedMessages = useDmStore((state) => state.messages[threadId]);
  const messages = useMemo(() => storedMessages ?? [], [storedMessages]);
  const typing = useDmStore((state) => state.typing[threadId]) ?? [];
  const definitions = useDmStore((state) => state.drafts[threadId]) ?? '';
  const send = useDmStore((state) => state.send);
  const loadMessages = useDmStore((state) => state.loadMessages);
  const syncThreadTyping = useDmStore((state) => state.syncThreadTyping);
  const retry = useDmStore((state) => state.retry);
  const setDraft = useDmStore((state) => state.setDraft);
  const setActiveThread = useDmStore((state) => state.setActiveThread);
  const armDisappearing = useDmStore((state) => state.armDisappearing);
  const purgeVanished = useDmStore((state) => state.purgeVanished);
  const toggleReaction = useDmStore((state) => state.toggleReaction);
  const updateLiveLocation = useDmStore((state) => state.updateLiveLocation);
  const stopLiveLocation = useDmStore((state) => state.stopLiveLocation);
  const togglePinMessage = useDmStore((state) => state.togglePinMessage);
  const toggleStar = useDmStore((state) => state.toggleStar);
  const editMessage = useDmStore((state) => state.editMessage);
  const unsendMessage = useDmStore((state) => state.unsendMessage);
  const deleteMessage = useDmStore((state) => state.deleteMessage);
  const acceptRequest = useDmStore((state) => state.acceptRequest);
  const declineRequest = useDmStore((state) => state.declineRequest);

  const { notice, show } = useNotice();
  const listRef = useRef<FlatList<Row>>(null);

  const thankGiftId = typeof params.thankGift === 'string' ? params.thankGift : '';
  const thankGiftRow = useGiftStore((state) =>
    thankGiftId ? state.gifts.find((item) => item.id === thankGiftId) : undefined
  );
  const [text, setText] = useState(definitions);
  const draftDirty = useRef(false);
  // The Gratitude button on the gift page thanks the sender when this message
  // goes out, not when the chat opens.
  const [thankPending, setThankPending] = useState(Boolean(thankGiftId));
  const [noteReplyApplied, setNoteReplyApplied] = useState(false);
  const [callReplyApplied, setCallReplyApplied] = useState(false);
  const [noteRef, setNoteRef] = useState<DmMessage['noteRef'] | null>(() =>
    params.noteReply
      ? { noteId: String(params.noteId ?? ''), username: String(params.noteUser ?? ''), text: String(params.noteReply) }
      : null
  );
  const [replyTo, setReplyTo] = useState<DmMessage | null>(null);
  const [actionsFor, setActionsFor] = useState<DmMessage | null>(null);
  const [seenFor, setSeenFor] = useState<DmMessage | null>(null);
  const [reactionsFor, setReactionsFor] = useState<DmMessage | null>(null);
  const [viewerFor, setViewerFor] = useState<DmMessage | null>(null);
  const [replyFromLink, setReplyFromLink] = useState(false);
  const [attachOpen, setAttachOpen] = useState(false);
  const [giftOpen, setGiftOpen] = useState(false);
  const [pickerTab, setPickerTab] = useState<PickerTab | null>(null);
  const [postPicker, setPostPicker] = useState<'post' | 'reel' | null>(null);
  const [profilePicker, setProfilePicker] = useState(false);
  const [locationPicker, setLocationPicker] = useState(false);
  const [liveSheet, setLiveSheet] = useState(false);
  const [editFor, setEditFor] = useState<DmMessage | null>(null);
  const [editText, setEditText] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (noteReplyApplied || !params.noteReply) return;
    const quote = String(params.noteReply).slice(0, 80);
    const replied = `Replied to your note: “${quote}”`;
    setText(replied);
    setDraft(threadId, replied);
    draftDirty.current = true;
    setNoteReplyApplied(true);
    // POST /notes/:id/reply is also recorded by the viewer store.
  }, [noteReplyApplied, params.noteReply, params.noteUser]);

  /*
   * One screen serves every thread (/direct/t/:threadId). Moving from one
   * thread to another must drop the state that belonged to the old one, or a
   * reply target from the last chat would show above the new chat's composer.
   */
  useEffect(() => {
    setReplyTo(null);
    setReplyFromLink(false);
    setActionsFor(null);
    setSeenFor(null);
    setReactionsFor(null);
    setViewerFor(null);
    // Chat Details opens search with ?search=1 on the same effect.
    setSearchOpen(params.search === '1');
    setSearchTerm('');
  }, [params.search, threadId]);

  // A `?replyTo=` link puts that message in the reply bar above the composer.
  useEffect(() => {
    if (replyFromLink || !params.replyTo) return;
    const target = messages.find((item) => item.id === String(params.replyTo));
    if (!target) return;
    setReplyTo(target);
    setReplyFromLink(true);
  }, [messages, params.replyTo, replyFromLink]);

  // Vanish mode: opening the chat starts the countdown, a tick removes it.
  useEffect(() => {
    if (!threadId) return;
    armDisappearing(threadId);
    const tick = setInterval(() => purgeVanished(threadId), 1000);
    return () => clearInterval(tick);
  }, [armDisappearing, purgeVanished, threadId]);

  useEffect(() => {
    if (callReplyApplied || !params.callReply) return;
    setText(String(params.callReply));
    setDraft(threadId, String(params.callReply));
    draftDirty.current = true;
    setCallReplyApplied(true);
  }, [callReplyApplied, params.callReply, setDraft, threadId]);

  // Switching chats loads that chat's saved unsent text once. Later hydration
  // from AsyncStorage fills an untouched composer, but never overwrites typing.
  useEffect(() => {
    draftDirty.current = false;
    setText(definitions);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threadId]);
  useEffect(() => {
    if (draftDirty.current) return;
    setText((current) => (current === definitions ? current : definitions));
  }, [definitions]);

  const thread = useMemo(() => threads.find((item) => item.id === threadId), [threads, threadId]);
  const other = thread?.kind === 'direct' ? thread.members.find((member) => member !== me) : undefined;
  const otherGone = other ? goneAccounts[other] : undefined;
  const otherStanding = useSuspendedStore((state) =>
    other ? state.publicStatuses[other] : undefined
  );
  const name = thread?.nickname || thread?.title || other || 'Conversation';
  const online = Boolean(other && !otherGone && isOnline(other));
  // Archived: this route, `?archived=true`, or the thread itself.
  const archivedView = archivedOverride || params.archived === 'true' || Boolean(thread?.archived);

  // The chat theme paints the background and both bubble colours for everyone.
  // The wallpaper is yours only and sits over the theme background.
  const chatTheme = themeById(thread?.theme);
  const chatWallpaper = thread?.wallpaper;
  // Double-tap sends your quick reaction: your pick, else the theme's emoji.
  const quickEmoji = suggestedEmoji(thread?.theme, thread?.quickEmoji);

  // /direct/t/123/stickers, /gifs, /emojis and /avatars land here with ?picker=…
  useEffect(() => {
    const wanted = String(params.picker ?? '');
    if (['recent', 'stickers', 'gifs', 'emojis', 'avatars'].includes(wanted)) {
      setPickerTab(wanted as PickerTab);
    }
  }, [params.picker]);

  useFocusEffect(
    useCallback(() => {
      if (!threadId) return undefined;
      setActiveThread(threadId);
      // GET /api/threads/:id/messages: the Worker's rows replace the cache.
      void loadMessages(threadId);
      void syncThreadTyping(threadId);
      const timer = setInterval(() => {
        void loadMessages(threadId);
        void syncThreadTyping(threadId);
      }, 5000);
      return () => { clearInterval(timer); setActiveThread(null); };
    }, [threadId, setActiveThread, loadMessages, syncThreadTyping])
  );

  // An AI character writing a story reply: refresh fast until the answer lands.
  const typingCount = typing.length;
  useEffect(() => {
    if (!threadId || typingCount === 0) return;
    const timer = setInterval(() => {
      void loadMessages(threadId);
      void syncThreadTyping(threadId);
    }, 1200);
    return () => clearInterval(timer);
  }, [threadId, typingCount, loadMessages, syncThreadTyping]);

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
          label: `${dayLabel(message.createdAt)} · ${clockTime(message.createdAt)}`,
        });
      }
      const mine = message.senderId === me;
      const newGroup =
        !previous || previous.senderId !== message.senderId || !sameDay(previous.createdAt, message.createdAt);
      const showTail = !next || next.senderId !== message.senderId || !sameDay(next.createdAt, message.createdAt);
      const sameStoryReply = Boolean(
        previous && message.kind === 'story' && previous.kind === 'story' && previous.senderId === message.senderId &&
        !previous.storyLike && !message.storyLike &&
        ((message.storyId && previous.storyId === message.storyId) ||
          (message.storyHighlightId && previous.storyHighlightId === message.storyHighlightId))
      );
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
        showStoryThumb: !sameStoryReply,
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
    if (!guardRestrictedAction('dm')) return;
    const body = text.trim();
    if (!body) return;
    const id = send(threadId, { kind: 'text', text: body, replyToId: replyTo?.id, noteRef: noteRef ?? undefined });
    if (!id) {
      show('Could not send the message.');
      return;
    }
    setText('');
    draftDirty.current = false;
    setDraft(threadId, '');
    setReplyTo(null);
    setNoteRef(null);
    emitTyping(threadId, false);
    scrollToEnd();
    if (thankPending && thankGiftId) {
      useGiftStore.getState().thankGift(thankGiftId);
      setThankPending(false);
    }
  };

  const sendFromPicker = (payload: Parameters<typeof send>[1]) => {
    if (!guardRestrictedAction('dm')) return;
    send(threadId, payload);
    scrollToEnd();
  };

  /*
   * Live location, as the Direct spec asks: the card carries the position and
   * a time limit. The device position is real (expo-location), so the share
   * starts from the current fix. A refused permission says so and sends nothing.
   */
  const startLiveLocation = async (minutes: number) => {
    setLiveSheet(false);
    const result = await currentFix();
    if (result.denied) {
      show('Allow location access to share where you are.');
      return;
    }
    if (!result.fix) {
      show('Could not read your location. Try again.');
      return;
    }
    sendFromPicker({
      kind: 'live_location',
      latitude: result.fix.latitude,
      longitude: result.fix.longitude,
      liveUntil: liveUntil(minutes),
    });
  };

  // An active own live share follows the device while this thread is open.
  const activeLive = messages.find(
    (item) =>
      item.kind === 'live_location' &&
      item.senderId === me &&
      !item.liveStopped &&
      Boolean(item.liveUntil) &&
      new Date(item.liveUntil!).getTime() > Date.now()
  );
  const activeLiveId = activeLive?.id;
  useEffect(() => {
    if (!activeLiveId) return;
    let stop: (() => void) | undefined;
    let cancelled = false;
    void watchFix((fix) => updateLiveLocation(threadId, activeLiveId, fix)).then((cleanup) => {
      if (cancelled) cleanup();
      else stop = cleanup;
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [activeLiveId, threadId, updateLiveLocation]);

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

  const shareMedia = async (message: DmMessage | null) => {
    if (!message?.media) return;
    try {
      await Share.share({ message: message.media });
    } catch {
      show('Could not share this file.');
    }
  };

  const copyMessage = async (message: DmMessage) => {
    const value = message.text?.trim() || previewOf(message);
    await Clipboard.setStringAsync(value);
    show('Copied');
  };

  /*
   * A bookmarked /direct/t/:id link cannot get around a block. If either side
   * blocked the other, the two-pane chat is replaced by the blocked view, which
   * shows the ban and, only when I blocked them, an Unblock button.
   */
  if (
    other &&
    (blockedUsers.some((entry) => entry.username === other) || blockedByOthers.includes(other))
  ) {
    return <Redirect href={`/direct/blocked/${other}`} />;
  }

  if (!thread) {
    return (
      <SafeAreaView
        style={[styles.screen, { backgroundColor: theme.background }, tablet && styles.twoPane]}
        edges={['top']}>
        {tablet ? <DmSidebar activeId={threadId} /> : null}
        <EmptyDm
          title="Conversation not found"
          text="This link does not point to a conversation any more."
          actionLabel="Open inbox"
          onAction={() => go('/direct/inbox')}
        />
      </SafeAreaView>
    );
  }

  /*
   * Sender view: a request I started has no reply yet. It is not the receiver's
   * "Accept to reply" bar, and the three-message limit until the other person
   * accepts is the rule the brief asks for.
   */
  const myMessageCount = messages.filter((item) => item.senderId === me).length;
  const senderRequest = Boolean(thread.request && thread.requestIncoming === false && messages.every((item) => item.senderId === me));
  const requestLimitReached = senderRequest && myMessageCount >= 3 && thread.request;
  const incomingRequest = Boolean(thread.request && thread.requestIncoming !== false);

  const subtitle = otherGone
    ? goneAccountLabel(otherGone.status)
    : typing.length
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
    <SafeAreaView
      style={[styles.screen, { backgroundColor: theme.background }, tablet && styles.twoPane]}
      edges={['top']}>
      {/* Wide window: the thread list stays on the left while the chat runs. */}
      {tablet ? <DmSidebar activeId={threadId} /> : null}
      <ChatHeader
        thread={thread}
        name={name}
        subtitle={subtitle}
        online={online}
        muted={Boolean(thread.muted)}
        username={other ?? undefined}
        verified={Boolean(other && users[other]?.isVerified)}
        closeFriend={Boolean(other && !thread.request && isCloseFriendOf(other, me))}
        onBack={() => goBack('/direct/inbox')}
        onAudioCall={() => go(`/direct/t/${thread.id}/call/audio`)}
        onVideoCall={() =>
          go(`/direct/t/${thread.id}/call/${thread.kind === 'group' ? 'group' : 'video'}`)
        }
        onOpenInfo={() => go(`/direct/t/${thread.id}/info`)}
        onGift={
          other && !otherGone && !thread.request ? () => setGiftOpen(true) : undefined
        }
        callsEnabled={!thread.request && !otherGone}
      />
      <ActiveCallBar threadId={thread.id} />

      {archivedView ? (
        <View style={[styles.archivedBar, { backgroundColor: theme.surface, borderBottomColor: theme.border }]}>
          <Ionicons name="archive-outline" size={16} color={theme.textMuted} />
          <Text style={[styles.archivedText, { color: theme.textMuted }]}>
            This chat is archived. It does not notify you.
          </Text>
          <Pressable
            onPress={() => {
              useDmStore.getState().unarchiveChat(thread.id);
              show('Unarchived');
            }}
            style={[styles.archivedButton, { backgroundColor: theme.accent }]}
            accessibilityRole="button"
            accessibilityLabel="Unarchive chat">
            <Text style={[styles.archivedButtonText, { color: theme.onAccent }]}>Unarchive</Text>
          </Pressable>
        </View>
      ) : null}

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

      {/* Android draws edge to edge: the window does not shrink for the
          keyboard, so the composer needs the height as bottom padding. */}
      <KeyboardAvoidingView
        style={{ flex: 1, paddingBottom: Platform.OS === 'ios' ? 0 : keyboardHeight }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ flex: 1 }}>
        <ChatBackground theme={chatTheme} wallpaper={chatWallpaper} />
        <FlatList
          ref={listRef}
          data={rows}
          keyExtractor={(row) => row.key}
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingTop: 12, paddingBottom: 8 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          onContentSizeChange={() => scrollToEnd(false)}
          onScrollToIndexFailed={({ averageItemLength, index }) => {
            listRef.current?.scrollToOffset({ offset: averageItemLength * index, animated: true });
          }}
          ListHeaderComponent={
            thankGiftId &&
            !messages.some((item) => item.kind === 'gift' && item.interactionId === thankGiftId) ? (
              // A gift sent on a reel or a post has no chat row yet: the card
              // sits at the top of the chat that Thank sender just opened.
              <View style={styles.giftHead}>
                <View style={styles.dateRow}>
                  <View style={[styles.datePill, { backgroundColor: theme.dmInput }]}>
                    <Text style={[styles.dateLabel, { color: theme.textMuted }]}>
                      {dayLabel(thankGiftRow?.createdAt ?? new Date().toISOString())} ·{' '}
                      {clockTime(thankGiftRow?.createdAt ?? new Date().toISOString())}
                    </Text>
                  </View>
                </View>
                <GiftBubble giftId={thankGiftId} />
              </View>
            ) : null
          }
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
            // A theme change is a centred system line, not a bubble.
            if (item.type === 'message' && item.message.system) {
              return (
                <Text style={[styles.systemLine, { color: theme.textMuted }]}>{"\n"}{item.message.text}</Text>
              );
            }
            if (item.type === 'date') {
              return (
                <View style={styles.dateRow}>
                  <View style={[styles.datePill, { backgroundColor: theme.dmInput }]}>
                    <Text style={[styles.dateLabel, { color: theme.textMuted }]}>{item.label}</Text>
                  </View>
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
                  bubbleColor={chatTheme.ownBubble}
                  bubbleTextColor={chatTheme.ownText}
                  otherBubbleColor={chatTheme.otherBubble}
                  otherBubbleTextColor={chatTheme.otherText}
                  seenBy={item.seenBy}
                  replyTo={item.replyTo}
                  onLongPress={setActionsFor}
                  onDoubleTap={(message) => toggleReaction(thread.id, message.id, quickEmoji)}
                  onSwipeReply={(message) => setReplyTo(message)}
                  onRetry={(message) => retry(thread.id, message.id)}
                  onOpenSeen={() => setSeenFor(item.message)}
                  onOpenReactions={() => setReactionsFor(item.message)}
                  onOpenMedia={setViewerFor}
                  showStoryThumb={item.showStoryThumb}
                  onStoryUnavailable={() => show('Story unavailable')}
                  onStopLive={(message) => {
                    stopLiveLocation(thread.id, message.id);
                    show('Stopped sharing your location');
                  }}
                />
              </View>
            );
          }}
          ListFooterComponent={
            typing.length ? (
              <View style={styles.typingRow}>
                <View style={[styles.typingBubble, { backgroundColor: theme.dmOtherBubble }]}>
                  <TypingDots color={theme.dmOtherText} />
                </View>
                <Text style={[styles.typingText, { color: theme.textMuted }]}>
                  {typing.join(', ')} typing…
                </Text>
              </View>
            ) : null
          }
        />

        </View>

        {senderRequest ? (
          <View
            style={[
              styles.requestBar,
              { backgroundColor: theme.surface, borderTopColor: theme.border },
            ]}>
            <Ionicons name="paper-plane-outline" size={18} color={theme.textMuted} />
            <Text style={[styles.requestText, { color: theme.textMuted }]}>
              Request sent · {other} has not accepted yet. No read receipts, and you can send{' '}
              {Math.max(0, 3 - myMessageCount)} more {Math.abs(3 - myMessageCount) === 1 ? 'message' : 'messages'}.
            </Text>
          </View>
        ) : null}

        {incomingRequest && !senderRequest ? (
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
        ) : otherStanding?.status === 'suspended' ? (
          <View
            style={[
              styles.goneBar,
              {
                backgroundColor: theme.surface,
                borderTopColor: theme.border,
                paddingBottom: safeBottom + 10,
              },
            ]}>
            <Ionicons name="ban-outline" size={19} color={theme.danger} />
            <Text style={[styles.goneText, { color: theme.textMuted }]}>
              Account suspended. You cannot send or receive messages from this account.
            </Text>
          </View>
        ) : otherGone ? (
          <View
            style={[
              styles.goneBar,
              {
                backgroundColor: theme.surface,
                borderTopColor: theme.border,
                paddingBottom: safeBottom + 10,
              },
            ]}>
            <Ionicons name="pause-circle-outline" size={19} color={theme.textMuted} />
            <Text style={[styles.goneText, { color: theme.textMuted }]}>
              {otherGone.status === 'deactivated'
                ? 'Account deactivated. You cannot send messages right now.'
                : 'This account no longer exists. This conversation is read-only.'}
            </Text>
          </View>
        ) : requestLimitReached ? (
          <View
            style={[
              styles.goneBar,
              {
                backgroundColor: theme.surface,
                borderTopColor: theme.border,
                paddingBottom: safeBottom + 10,
              },
            ]}>
            <Ionicons name="hourglass-outline" size={19} color={theme.textMuted} />
            <Text style={[styles.goneText, { color: theme.textMuted }]}>
              You have sent 3 messages. You can send more when {other} accepts.
            </Text>
          </View>
        ) : (
        <View style={{ paddingBottom: safeBottom }}>
          <Composer
            value={text}
            onChangeText={(value) => {
              draftDirty.current = true;
              setText(value);
              setDraft(threadId, value);
            }}
            onSend={sendText}
            onPickCamera={() => void pickPhoto(true)}
            onQuickHeart={() => {
              if (!guardRestrictedAction('dm')) return;
              send(threadId, { kind: 'text', text: '❤️' });
              scrollToEnd();
            }}
            onAttach={() => setAttachOpen(true)}
            onSendVoice={(uri, durationMs) =>
              sendFromPicker({ kind: 'voice', media: uri, durationMs })
            }
            replyingTo={replyTo}
            onCancelReply={() => setReplyTo(null)}
            onNotice={show}
            onTyping={notifyTyping}
            autoRecord={String(params.record ?? '') === 'true'}
          />
        </View>
        )}
      </KeyboardAvoidingView>

      {/* Sticker / GIF / emoji picker sheet */}
      <StickerPicker
        visible={pickerTab !== null}
        initialTab={pickerTab ?? 'stickers'}
        onClose={() => setPickerTab(null)}
        onSendSticker={(sticker) =>
          sendFromPicker({ kind: 'sticker', text: sticker.glyph })
        }
        onSendGif={(gif) =>
          sendFromPicker({ kind: 'gif', media: gif.previewUrl, text: gif.title, gifMp4: gif.gifMp4 })
        }
        onInsertEmoji={(emoji) => setText((current) => current + emoji)}
        onSendEmoji={(emoji) => sendFromPicker({ kind: 'text', text: emoji })}
        onOpenPack={(packId) => {
          setPickerTab(null);
          go(`/direct/stickers/pack/${packId}`);
        }}
        onCreateAvatar={() => {
          setPickerTab(null);
          go('/settings/avatar/create');
        }}
      />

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
          if (actionsFor) go(`/direct/forward/${actionsFor.id}`);
        }}
        onTranscribe={
          actionsFor?.kind === 'voice'
            ? () => {
                const id = actionsFor.id;
                const already = useVoiceStore.getState().transcriptions[id];
                if (already) {
                  useVoiceStore.getState().hideTranscription(id);
                  show('Transcription hidden');
                } else {
                  useVoiceStore.getState().requestTranscription(id);
                  show('Transcribing…');
                }
              }
            : undefined
        }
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
        onReport={() => {
          const message = actionsFor;
          if (!message) return;
          void submitPlatformReport({
            content_type: 'message',
            content_id: message.id,
            reason: 'other',
            ...(message.text ? { details: `Reported message: ${message.text}`.slice(0, 1000) } : {}),
          })
            .then(() => show('Report sent. Thanks for telling us.'))
            .catch((error) => show(error?.message || 'Could not send report'));
        }}
      />

      {/* Attachment options */}
      <Sheet visible={attachOpen} onClose={() => setAttachOpen(false)} title="Send">
        <ListRow title="Camera" subtitle="Take a photo or video" icon="camera-outline" onPress={() => { setAttachOpen(false); void pickPhoto(true); }} />
        <ListRow title="Photos and videos" subtitle="Choose from your device" icon="images-outline" onPress={() => { setAttachOpen(false); void pickPhoto(false); }} />
        <ListRow title="Stickers, GIFs and emojis" icon="happy-outline" onPress={() => { setAttachOpen(false); setPickerTab('stickers'); }} />
        <ListRow title="Gift" icon="gift-outline" onPress={() => { setAttachOpen(false); setGiftOpen(true); }} />
        <ListRow title="Poll" icon="stats-chart-outline" onPress={() => { setAttachOpen(false); go(`/direct/t/${thread.id}/poll/create`); }} />
        <ListRow title="Question" icon="help-circle-outline" onPress={() => { setAttachOpen(false); go(`/direct/t/${thread.id}/question/create`); }} />
        <ListRow title="Quiz" icon="game-controller-outline" onPress={() => { setAttachOpen(false); go(`/direct/t/${thread.id}/quiz/create`); }} />
        <ListRow title="Share a post" icon="grid-outline" onPress={() => { setAttachOpen(false); setPostPicker('post'); }} />
        <ListRow title="Share a reel" icon="film-outline" onPress={() => { setAttachOpen(false); setPostPicker('reel'); }} />
        <ListRow title="Location" icon="location-outline" onPress={() => { setAttachOpen(false); setLocationPicker(true); }} />
        <ListRow title="Live location" icon="navigate-outline" onPress={() => { setAttachOpen(false); setLiveSheet(true); }} />
        <ListRow title="Profile" icon="person-circle-outline" onPress={() => { setAttachOpen(false); setProfilePicker(true); }} />
        <ListRow title="Ask Esogram AI" icon="sparkles-outline" onPress={() => { setAttachOpen(false); go(`/direct/ai?side=${thread.id}`); }} />
      </Sheet>

      {/* Send Gift: a sheet over the chat, one person per gift */}
      {other ? (
        <SendGiftSheet
          visible={giftOpen}
          threadId={thread.id}
          receiver={other}
          receiverName={name}
          onClose={() => setGiftOpen(false)}
          onNotice={show}
        />
      ) : null}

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

      {/* Live location: how long the position stays visible */}
      <Sheet visible={liveSheet} onClose={() => setLiveSheet(false)} title="Share live location">
        {LIVE_DURATIONS.map((option) => (
          <ListRow
            key={option.minutes}
            title={option.label}
            icon="navigate-outline"
            onPress={() => void startLiveLocation(option.minutes)}
          />
        ))}
      </Sheet>

      {/* Seen by: the avatar under a bubble opens this */}
      <Sheet visible={Boolean(seenFor)} onClose={() => setSeenFor(null)} title="Seen by">
        {other ? (
          <ListRow
            title={other}
            subtitle={
              seenFor
                ? new Date(seenFor.createdAt).toLocaleString(undefined, {
                    day: 'numeric',
                    month: 'short',
                    hour: 'numeric',
                    minute: '2-digit',
                  })
                : ''
            }
            icon="checkmark-done-outline"
          />
        ) : (
          <EmptyDm title="No one yet" text="The avatar appears when the other person reads the message." />
        )}
        <Text style={[styles.searchHint, { color: theme.textMuted }]}>
          Read receipts are on in Message settings.
        </Text>
      </Sheet>

      {/* Who reacted, and with what */}
      <Sheet
        visible={Boolean(reactionsFor)}
        onClose={() => setReactionsFor(null)}
        title="Reactions">
        {Object.entries(reactionsFor?.reactions ?? {})
          .filter(([, people]) => people.length > 0)
          .map(([emoji, people]) => (
            <ListRow
              key={emoji}
              title={`${emoji}  ${people.join(', ')}`}
              subtitle={`${people.length} ${people.length === 1 ? 'reaction' : 'reactions'}`}
              icon="heart-outline"
              onPress={() => {
                if (!reactionsFor) return;
                toggleReaction(thread.id, reactionsFor.id, emoji);
                setReactionsFor(null);
                show('Reaction removed');
              }}
            />
          ))}
      </Sheet>

      {/* Full-screen media: pinch to zoom, save, share, forward */}
      <Modal
        visible={Boolean(viewerFor)}
        transparent
        animationType="fade"
        onRequestClose={() => setViewerFor(null)}>
        <View style={styles.viewer}>
          <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
            <View style={styles.viewerBar}>
              <Pressable
                onPress={() => setViewerFor(null)}
                style={styles.viewerIcon}
                accessibilityRole="button"
                accessibilityLabel="Close">
                <Ionicons name="close" size={26} color="#FFFFFF" />
              </Pressable>
              <Text style={styles.viewerName} numberOfLines={1}>
                {viewerFor?.senderId === me ? 'You' : viewerFor?.senderId}
              </Text>
              <Pressable
                onPress={() => void shareMedia(viewerFor)}
                style={styles.viewerIcon}
                accessibilityRole="button"
                accessibilityLabel="Share">
                <Ionicons name="share-outline" size={23} color="#FFFFFF" />
              </Pressable>
            </View>
            <View style={{ flex: 1 }}>
              {viewerFor?.media ? (
                <ZoomablePhoto source={viewerFor.media} altText="Shared in a message" />
              ) : null}
            </View>
            <View style={styles.viewerActions}>
              <Pressable
                onPress={() => show('Saved to your device')}
                style={styles.viewerAction}
                accessibilityRole="button">
                <Ionicons name="download-outline" size={22} color="#FFFFFF" />
                <Text style={styles.viewerActionText}>Save</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  const target = viewerFor;
                  setViewerFor(null);
                  if (target) go(`/direct/forward/${target.id}`);
                }}
                style={styles.viewerAction}
                accessibilityRole="button">
                <Ionicons name="arrow-redo-outline" size={22} color="#FFFFFF" />
                <Text style={styles.viewerActionText}>Forward</Text>
              </Pressable>
              <Pressable
                onPress={() => void shareMedia(viewerFor)}
                style={styles.viewerAction}
                accessibilityRole="button">
                <Ionicons name="share-social-outline" size={22} color="#FFFFFF" />
                <Text style={styles.viewerActionText}>Share</Text>
              </Pressable>
            </View>
          </SafeAreaView>
        </View>
      </Modal>

      {/* Edit a message */}
      <Modal visible={Boolean(editFor)} transparent animationType="slide" onRequestClose={() => setEditFor(null)}>
        <KeyboardAvoidingView
          style={styles.sheetRoot}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Pressable style={styles.backdrop} onPress={() => setEditFor(null)} />
          <View style={[styles.sheet, { backgroundColor: theme.background, borderColor: theme.border, paddingBottom: safeBottom + 16 + (Platform.OS === 'ios' ? 0 : keyboardHeight) }]}>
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
        </KeyboardAvoidingView>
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
  twoPane: { paddingLeft: 350 },
  pinned: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  pinnedText: { flex: 1, fontSize: 12, fontWeight: '600' },
  systemLine: { fontSize: 12, textAlign: 'center', paddingHorizontal: 40, paddingVertical: 6 },
  pinnedLabel: { fontSize: 11 },
  dateRow: { alignItems: 'center', paddingHorizontal: 24, paddingVertical: 10 },
  giftHead: { paddingBottom: 10, paddingLeft: 12 },
  datePill: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 12 },
  goneBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingTop: 13,
  },
  goneText: { flex: 1, fontSize: 13, lineHeight: 18 },
  dateLabel: { fontSize: 12, fontWeight: '600' },
  emptyChat: { alignItems: 'center', paddingTop: 70, gap: 8 },
  emptyName: { fontSize: 20, fontWeight: '700', marginTop: 8 },
  emptyText: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  typingRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingTop: 8 },
  typingBubble: { borderRadius: 18, paddingHorizontal: 14, paddingVertical: 12 },
  typingText: { fontSize: 11 },
  archivedBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  archivedText: { flex: 1, fontSize: 12 },
  archivedButton: { borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6 },
  archivedButtonText: { fontSize: 12, fontWeight: '700' },
  viewer: { flex: 1, backgroundColor: '#000000' },
  viewerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    minHeight: 48,
  },
  viewerIcon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  viewerName: { color: '#FFFFFF', fontSize: 14, fontWeight: '600', flex: 1, textAlign: 'center' },
  viewerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingVertical: 14,
  },
  viewerAction: { alignItems: 'center', gap: 4, paddingHorizontal: 18 },
  viewerActionText: { color: '#FFFFFF', fontSize: 11 },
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
  requestAccept: { borderRadius: 18, paddingHorizontal: 18, paddingVertical: 9 },
});
