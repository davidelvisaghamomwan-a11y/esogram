/**
 * Share a feed post without leaving the feed.
 *
 * The sheet floats over the post it belongs to. The friend list is the people
 * you follow plus the people you already have a chat with, with the newest chat
 * first. Each Send makes a DM with a post card inside; the sheet stays open so
 * the same post can go to several friends in a row.
 *
 * Copy Link, Share to Story, WhatsApp and More sit along the bottom.
 */
import { sendRankingSignal } from '@/lib/rankingApi';
import * as Clipboard from 'expo-clipboard';
import { useMemo, useState } from 'react';
import { Linking, Share } from 'react-native';
import type { FeedPost } from '@/lib/feed';
import { postDescriptionFirstLine } from '@/lib/postDescription';
import { ShareSheet, type SharePerson } from '@/components/share/ShareSheet';
import { SaveToPlaylistSheet } from '@/components/SaveToPlaylistSheet';
import { useDmStore } from '@/store/dmStore';
import { useProfileStore } from '@/store/profileStore';
import { generatePostLink } from '@/utils/deepLink';
import { go } from '@/utils/navigation';

/** "Active now", "Active 5m ago", "Active 2h ago" from the last chat activity. */
function activeLabel(iso?: string | null): string {
  if (!iso) return 'Active recently';
  const minutes = Math.max(0, (Date.now() - new Date(iso).getTime()) / 60000);
  if (minutes < 5) return 'Active now';
  if (minutes < 60) return `Active ${Math.round(minutes)}m ago`;
  if (minutes < 1440) return `Active ${Math.round(minutes / 60)}h ago`;
  return `Active ${Math.round(minutes / 1440)}d ago`;
}

export function PostShareSheet({
  post,
  visible,
  onClose,
}: {
  post: FeedPost;
  visible: boolean;
  onClose: () => void;
}) {
  const users = useProfileStore((state) => state.users);
  const me = useProfileStore((state) => state.me);
  const following = useProfileStore((state) => state.following);
  const threads = useDmStore((state) => state.threads);
  const [playlistOpen, setPlaylistOpen] = useState(false);
  const isVideo = post.media.some((item) => item.type === 'video');
  const canReuse = post.allowReuse === true || post.author.username === me;

  const link = generatePostLink(post.id);
  const description = postDescriptionFirstLine(post.caption);
  const message = description
    ? `${post.author.username} on Esogram: ${description}\n${link}`
    : `${post.author.username} on Esogram\n${link}`;

  const people = useMemo<SharePerson[]>(() => {
    // Newest chat first, then everybody this account follows.
    const direct = threads
      .filter((thread) => thread.kind === 'direct' && thread.members.includes(me))
      .sort(
        (left, right) =>
          new Date(right.lastActivity).getTime() - new Date(left.lastActivity).getTime()
      );
    const rows: SharePerson[] = [];
    const seen = new Set<string>();
    for (const thread of direct) {
      const other = thread.members.find((member) => member !== me);
      if (!other || seen.has(other) || !users[other]) continue;
      seen.add(other);
      rows.push({
        username: other,
        name: users[other]?.displayName,
        avatar: thread.avatar ?? users[other]?.avatar,
        status: activeLabel(thread.lastActivity),
      });
    }
    for (const username of following[me] ?? []) {
      if (seen.has(username) || username === me || !users[username]) continue;
      seen.add(username);
      rows.push({
        username,
        name: users[username]?.displayName,
        avatar: users[username]?.avatar,
        status: 'Active recently',
      });
    }
    return rows;
  }, [following, me, threads, users]);

  const sendTo = (username: string) => {
    const dm = useDmStore.getState();
    const threadId = dm.ensureThreadWith(username);
    if (!threadId) return;
    dm.send(threadId, { kind: 'post', postId: post.id });
  };

  // The sheet shows its own "Link copied" line under the actions.
  const copyLink = async () => {
    await Clipboard.setStringAsync(link);
    sendRankingSignal({ postId: post.id, signal: 'copy_link' });
  };

  const whatsapp = async () => {
    const url = `whatsapp://send?text=${encodeURIComponent(message)}`;
    try {
      const can = await Linking.canOpenURL(url);
      if (!can) throw new Error('no whatsapp');
      await Linking.openURL(url);
    } catch {
      // No WhatsApp: the link still reaches the clipboard.
      await Clipboard.setStringAsync(link);
    }
  };

  const systemShare = async () => {
    try {
      const result = await Share.share({ message, url: link });
      if (result.action === Share.sharedAction) sendRankingSignal({ postId: post.id, signal: 'share' });
    } catch {
      // The system sheet was dismissed; nothing to do.
    }
  };

  const openDuetStitch = (mode: 'duet' | 'stitch') => {
    onClose();
    go(`/create-flow/duet?mode=${mode}&postId=${encodeURIComponent(post.id)}`);
  };

  return (
    <>
      <ShareSheet
        visible={visible && !playlistOpen}
        onClose={onClose}
        people={people}
        onSendTo={sendTo}
        onCopyLink={() => void copyLink()}
        onSaveToPlaylist={() => setPlaylistOpen(true)}
        onDuet={isVideo && canReuse ? () => openDuetStitch('duet') : undefined}
        onStitch={isVideo && canReuse ? () => openDuetStitch('stitch') : undefined}
        onAddToStory={post.allowReuse ? () => {
          onClose();
          go(`/create/story?postId=${post.id}`);
        } : undefined}
        onWhatsApp={() => void whatsapp()}
        onShare={() => void systemShare()}
      />
      <SaveToPlaylistSheet
        visible={playlistOpen}
        postId={post.id}
        onClose={() => setPlaylistOpen(false)}
      />
    </>
  );
}
