/**
 * Sharing a reel.
 *
 * One hook, two surfaces: the sheet over the player and the `/reel/:id/share`
 * screen. Every option carries the public link https://instaclone.app/reel/:id,
 * so the receiver opens the same reel in the app or on the web:
 *   - Send in Direct: the reel arrives as a DM card in the thread.
 *   - Copy link, WhatsApp, Add to your story, the system share sheet.
 */
import * as Clipboard from 'expo-clipboard';
import * as Linking from 'expo-linking';
import { useState } from 'react';
import { Share } from 'react-native';
import { generateReelLink } from '@/utils/deepLink';
import { go } from '@/utils/navigation';
import type { Reel } from '@/lib/reels';
import { useDmStore } from '@/store/dmStore';
import { useProfileStore } from '@/store/profileStore';

export function useReelShare(reel: Reel | undefined) {
  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const threads = useDmStore((state) => state.threads);
  const send = useDmStore((state) => state.send);
  const [notice, setNotice] = useState('');

  const link = reel ? generateReelLink(reel.id) : '';
  const message = reel
    ? `${reel.username} on Instaclone: ${reel.caption || 'Watch this reel'}\n${link}`
    : link;

  const flash = (text: string) => {
    setNotice(text);
    setTimeout(() => setNotice(''), 2200);
  };

  const copy = async () => {
    if (!link) return;
    await Clipboard.setStringAsync(link);
    flash('Link copied');
  };

  const whatsapp = async () => {
    const url = `whatsapp://send?text=${encodeURIComponent(message)}`;
    try {
      const can = await Linking.canOpenURL(url);
      if (!can) throw new Error('no whatsapp');
      await Linking.openURL(url);
    } catch {
      await Clipboard.setStringAsync(link);
      flash('WhatsApp is not installed. Link copied.');
    }
  };

  const systemShare = async () => {
    try {
      await Share.share({ message });
    } catch {
      flash('Could not open the share sheet.');
    }
  };

  const addToStory = () => {
    if (reel) go(`/create/story?reelId=${reel.id}`);
  };

  const sendToThread = (threadId: string) => {
    if (!reel) return;
    send(threadId, { kind: 'reel', reelId: reel.id });
    go(`/direct/t/${threadId}`);
  };

  /** Send to people without leaving the player: one direct thread per person. */
  const sendToUsername = (username: string) => {
    const thread = threads.find(
      (item) =>
        item.kind === 'direct' &&
        item.members.length === 2 &&
        item.members.includes(me) &&
        item.members.includes(username) &&
        !item.request
    );
    if (thread) {
      sendToThread(thread.id);
      return;
    }
    // No thread yet: open a new DM with the reel as the first message.
    go(`/direct/${username}?reelId=${reel?.id ?? ''}`);
  };

  const directThreads = threads.filter(
    (thread) => !thread.request && !thread.archived && !thread.blocked
  );

  return {
    me,
    users,
    link,
    message,
    notice,
    flash,
    copy,
    whatsapp,
    systemShare,
    addToStory,
    sendToThread,
    sendToUsername,
    directThreads,
  };
}
