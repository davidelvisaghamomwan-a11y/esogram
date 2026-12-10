/**
 * Highlight viewer — /profile/:username/highlight/:highlightId
 *
 * Deep link: instaclone://profile/alex_travels/highlight/travel
 *
 * Five-second auto-play, tap right = next, tap left = prev, tap the username
 * for that profile, heart to like, reply to send a message, ... for share,
 * report and copy link. Swipe down or ✕ closes. The last slide goes back to the
 * profile it came from.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  Modal,
  PanResponder,
  Pressable,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { buildHighlightShare } from '@/components/profile/share';
import type { Highlight } from '@/lib/profileData';
import { useProfileStore } from '@/store/profileStore';
import { generateHighlightLink } from '@/utils/deepLink';
import { go, goBack } from '@/utils/navigation';
import { Notice, Sheet, useNotice } from '@/components/profile/ui';
import { confirm } from '@/utils/confirm';

const SLIDE_MS = 5000;
const TICK_MS = 80;

export default function HighlightViewerScreen() {
  const { username: rawUsername, highlightId: rawId } = useLocalSearchParams<{
    username?: string;
    highlightId?: string;
  }>();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const highlights = useProfileStore((state) => state.highlights);
  const archiveStories = useProfileStore((state) => state.archiveStories);
  const likedStories = useProfileStore((state) => state.likedStories);
  const toggleLikeStory = useProfileStore((state) => state.toggleLikeStory);
  const deleteHighlight = useProfileStore((state) => state.deleteHighlight);
  const { notice, show } = useNotice();

  const username = typeof rawUsername === 'string' && rawUsername ? rawUsername : me;
  const highlightId = typeof rawId === 'string' ? rawId : '';

  const highlight = useMemo<Highlight | undefined>(() => {
    const found = highlights.find((item) => item.id === highlightId && item.ownerUsername === username);
    if (found) return found;
    // Archive > Stories opens this viewer with the id `archive`.
    if (highlightId === 'archive') {
      const slides = archiveStories
        .filter((story) => story.username === username)
        .map((story) => ({
          id: story.id,
          image: story.image,
          createdAt: story.archivedAt,
          viewers: 0,
        }));
      if (slides.length > 0) {
        return { id: 'archive', ownerUsername: username, title: 'Archive', stories: slides };
      }
    }
    return undefined;
  }, [highlights, archiveStories, highlightId, username]);
  const stories = highlight?.stories ?? [];
  const owner = users[username];

  const [index, setIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const [replyOpen, setReplyOpen] = useState(false);
  const [reply, setReply] = useState('');
  const [moreOpen, setMoreOpen] = useState(false);
  const [paused, setPaused] = useState(false);
  const startedAt = useRef(Date.now());

  const close = () => goBack(`/profile/${username}`);

  // One timer per slide. Pausing holds the elapsed time instead of restarting.
  useEffect(() => {
    if (stories.length === 0) return;
    startedAt.current = Date.now() - progress * SLIDE_MS;
    if (paused) return;
    const timer = setInterval(() => {
      setProgress(Math.min(1, (Date.now() - startedAt.current) / SLIDE_MS));
    }, TICK_MS);
    return () => clearInterval(timer);
    // `progress` is intentionally not a dependency: the ref carries it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, paused, stories.length]);

  const goNext = () => {
    if (index < stories.length - 1) {
      setIndex(index + 1);
      setProgress(0);
      return;
    }
    close();
  };

  const goPrev = () => {
    if (index > 0) {
      setIndex(index - 1);
      setProgress(0);
    }
  };

  useEffect(() => {
    if (progress >= 1) goNext();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [progress]);

  // Swipe down closes, like a story viewer. Taps still reach the tap zones.
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, gesture) => gesture.dy > 12 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
      onPanResponderRelease: (_, gesture) => {
        if (gesture.dy > 80) close();
      },
    })
  ).current;

  const current = stories[index];

  if (!highlight || !current || !owner) {
    return (
      <View style={[styles.missing, { backgroundColor: '#000000' }]}>
        <Text style={styles.missingText}>This highlight is no longer available.</Text>
        <Pressable onPress={close} style={styles.missingButton} accessibilityRole="button">
          <Text style={styles.missingButtonText}>Back to profile</Text>
        </Pressable>
      </View>
    );
  }

  const liked = Boolean(likedStories[current.id]);
  const shareUrl = generateHighlightLink(owner.username, highlight.id);

  const copyLink = async () => {
    await Clipboard.setStringAsync(shareUrl);
    setMoreOpen(false);
    show('Link copied');
  };

  const sendReply = () => {
    // POST /stories/:id/reply
    setReplyOpen(false);
    setReply('');
    show('Reply sent');
  };

  return (
    <View style={styles.root} {...pan.panHandlers}>
      <Image source={{ uri: current.image }} style={StyleSheet.absoluteFill} resizeMode="cover" />
      <View style={styles.scrimTop} pointerEvents="none" />

      {/* Tap zones: left third goes back, the rest moves forward. */}
      <Pressable
        style={[styles.zone, { left: 0 }]}
        onPress={goPrev}
        onLongPress={() => setPaused(true)}
        onPressOut={() => setPaused(false)}
        accessibilityLabel="Previous story"
      />
      <Pressable
        style={[styles.zone, { right: 0, width: '67%' }]}
        onPress={goNext}
        onLongPress={() => setPaused(true)}
        onPressOut={() => setPaused(false)}
        accessibilityLabel="Next story"
      />

      <View style={[styles.chrome, { paddingTop: insets.top + 8 }]} pointerEvents="box-none">
        {/* Progress bars */}
        <View style={styles.progressRow} pointerEvents="none">
          {stories.map((story, i) => (
            <View key={story.id} style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  { width: `${(i < index ? 1 : i === index ? progress : 0) * 100}%` },
                ]}
              />
            </View>
          ))}
        </View>

        {/* Owner row: tap goes to the profile */}
        <View style={styles.headerRow}>
          <Pressable
            onPress={() => go(`/profile/${owner.username}`)}
            style={styles.owner}
            accessibilityRole="button"
            accessibilityLabel={`Open ${owner.username} profile`}>
            <Image source={{ uri: owner.avatar }} style={styles.avatar} />
            <Text style={styles.ownerName}>{owner.username}</Text>
            <Text style={styles.time}>{timeAgo(current.createdAt)}</Text>
          </Pressable>
          <Pressable onPress={close} style={styles.closeButton} accessibilityRole="button" accessibilityLabel="Close">
            <Ionicons name="close" size={28} color="#FFFFFF" />
          </Pressable>
        </View>
      </View>

      {/* Bottom actions */}
      <View style={[styles.bottom, { paddingBottom: insets.bottom + 10 }]}>
        <Pressable
          onPress={() => setReplyOpen(true)}
          style={styles.replyPill}
          accessibilityRole="button"
          accessibilityLabel="Reply to this story">
          <Text style={styles.replyText}>Send message…</Text>
        </Pressable>
        <Pressable
          onPress={() => toggleLikeStory(current.id)}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel={liked ? 'Unlike story' : 'Like story'}>
          <Ionicons name={liked ? 'heart' : 'heart-outline'} size={28} color={liked ? '#FF3040' : '#FFFFFF'} />
        </Pressable>
        <Pressable
          onPress={() => setMoreOpen(true)}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="More options">
          <Ionicons name="ellipsis-horizontal" size={26} color="#FFFFFF" />
        </Pressable>
      </View>

      {/* Reply */}
      <Modal visible={replyOpen} transparent animationType="fade" onRequestClose={() => setReplyOpen(false)}>
        <View style={styles.replyRoot}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setReplyOpen(false)} accessibilityLabel="Close reply" />
          <View style={[styles.replyBox, { backgroundColor: theme.background, borderColor: theme.border }]}>
            <Text style={[styles.replyTitle, { color: theme.text }]}>Reply to @{owner.username}</Text>
            <TextInput
              value={reply}
              onChangeText={setReply}
              autoFocus
              placeholder="Send a message…"
              placeholderTextColor={theme.textMuted}
              style={[styles.replyInput, { color: theme.text, borderColor: theme.border }]}
              onSubmitEditing={sendReply}
              returnKeyType="send"
            />
            <Pressable
              onPress={sendReply}
              disabled={!reply.trim()}
              style={[styles.sendButton, { backgroundColor: reply.trim() ? theme.accent : theme.border }]}
              accessibilityRole="button">
              <Text style={[styles.sendText, { color: theme.onAccent }]}>Send</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* More */}
      <Sheet visible={moreOpen} onClose={() => setMoreOpen(false)} title={highlight.title}>
        <Pressable
          onPress={async () => {
            setMoreOpen(false);
            await Share.share({ message: buildHighlightShare(owner.username, highlight.id, highlight.title) });
          }}
          style={styles.moreRow}
          accessibilityRole="button">
          <Text style={[styles.moreText, { color: theme.text }]}>Share highlight</Text>
        </Pressable>
        <Pressable
          onPress={() => {
            setMoreOpen(false);
            show('Report sent');
          }}
          style={styles.moreRow}
          accessibilityRole="button">
          <Text style={[styles.moreText, { color: theme.text }]}>Report</Text>
        </Pressable>
        <Pressable onPress={() => void copyLink()} style={styles.moreRow} accessibilityRole="button">
          <Text style={[styles.moreText, { color: theme.text }]}>Copy link</Text>
        </Pressable>
        {owner.username === me ? (
          <>
            <Pressable
              onPress={() => {
                setMoreOpen(false);
                go(`/profile/${owner.username}/highlight/edit/${highlight.id}`);
              }}
              style={styles.moreRow}
              accessibilityRole="button">
              <Text style={[styles.moreText, { color: theme.text }]}>Edit highlight</Text>
            </Pressable>
            <Pressable
              onPress={async () => {
                setMoreOpen(false);
                const ok = await confirm({
                  title: 'Delete highlight?',
                  message: 'The stories stay in your archive.',
                  confirmLabel: 'Delete',
                  destructive: true,
                });
                if (!ok) return;
                deleteHighlight(highlight.id);
                show('Highlight deleted');
                setTimeout(close, 300);
              }}
              style={styles.moreRow}
              accessibilityRole="button">
              <Text style={[styles.moreText, { color: '#FF3040' }]}>Delete highlight</Text>
            </Pressable>
          </>
        ) : null}
      </Sheet>

      <Notice message={notice} />
    </View>
  );
}

function timeAgo(iso: string): string {
  const hours = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 3_600_000));
  return hours < 24 ? `${hours}h` : `${Math.round(hours / 24)}d`;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
  scrimTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 160,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
  },
  zone: { position: 'absolute', top: 0, bottom: 0, width: '33%' },
  chrome: { paddingHorizontal: 12 },
  progressRow: { flexDirection: 'row', gap: 4, marginTop: 4 },
  progressTrack: { flex: 1, height: 3, borderRadius: 2, backgroundColor: 'rgba(255, 255, 255, 0.35)', overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: '#FFFFFF' },
  headerRow: { flexDirection: 'row', alignItems: 'center', marginTop: 10 },
  owner: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  avatar: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.8)' },
  ownerName: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
  time: { color: 'rgba(255, 255, 255, 0.75)', fontSize: 12 },
  closeButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  bottom: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
  },
  replyPill: {
    flex: 1,
    minHeight: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.7)',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  replyText: { color: 'rgba(255, 255, 255, 0.9)', fontSize: 14 },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  replyRoot: { flex: 1, justifyContent: 'center', padding: 24, backgroundColor: 'rgba(0, 0, 0, 0.55)' },
  replyBox: { borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, padding: 16 },
  replyTitle: { fontSize: 15, fontWeight: '700', marginBottom: 10 },
  replyInput: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    minHeight: 44,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  sendButton: { marginTop: 12, borderRadius: 8, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  sendText: { fontSize: 14, fontWeight: '700' },
  moreRow: { minHeight: 52, justifyContent: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(128,128,128,0.25)' },
  moreText: { fontSize: 15 },
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 32 },
  missingText: { color: '#FFFFFF', fontSize: 15, textAlign: 'center' },
  missingButton: { borderRadius: 8, borderWidth: 1, borderColor: '#FFFFFF', paddingHorizontal: 20, minHeight: 44, justifyContent: 'center' },
  missingButtonText: { color: '#FFFFFF', fontWeight: '700' },
});
