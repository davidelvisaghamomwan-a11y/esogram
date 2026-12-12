/**
 * Share a post — /post/:postId/share
 *
 * Deep link: esogram://post/123/share
 *
 * The post stays visible at the top and the dark share sheet slides over it:
 * search, Create group, one row per person with a circle to pick, then the
 * round buttons for Add to story, WhatsApp, Share and Copy link.
 *
 * Every option uses the public link https://esogram.app/post/:postId, so the
 * receiver opens the same post on the web or in the app.
 */
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { Image, Linking, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/Avatar';
import { ShareSheet, type SharePerson } from '@/components/share/ShareSheet';
import { toImageSource } from '@/lib/feed';
import { usePost } from '@/store/feedStore';
import { useDmStore } from '@/store/dmStore';
import { useNotificationStore } from '@/store/notificationStore';
import { useProfileStore } from '@/store/profileStore';
import { generatePostLink } from '@/utils/deepLink';
import { go, goBack } from '@/utils/navigation';

function flash(text: string) {
  useNotificationStore.getState().flash(text);
}

export default function SharePostScreen() {
  const { postId: raw } = useLocalSearchParams<{ postId?: string }>();
  const postId = typeof raw === 'string' ? raw : '';
  const insets = useSafeAreaInsets();

  const post = usePost(postId);
  const users = useProfileStore((state) => state.users);
  const me = useProfileStore((state) => state.me);

  const link = generatePostLink(postId);
  const message = post
    ? `${post.author.username} on Esogram: ${post.caption}\n${link}`
    : link;

  const people = useMemo<SharePerson[]>(
    () =>
      Object.keys(users)
        .filter((username) => username !== me)
        .map((username) => ({
          username,
          name: users[username]?.displayName,
          avatar: users[username]?.avatar,
        })),
    [users, me]
  );

  const copy = async () => {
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
      await Share.share({ message, url: link });
    } catch {
      flash('Could not open the share sheet.');
    }
  };

  const sendTo = (usernames: string[]) => {
    const dm = useDmStore.getState();
    let lastThread: string | null = null;
    for (const username of usernames) {
      const threadId = dm.ensureThreadWith(username);
      if (!threadId) continue;
      dm.send(threadId, { kind: 'post', postId });
      lastThread = threadId;
    }
    if (lastThread) go(`/direct/t/${lastThread}`);
    else flash('Could not open a chat');
  };

  return (
    <View style={styles.screen}>
      {/* The post behind the sheet, so the sharer knows what they send. */}
      {post ? (
        <View style={styles.preview}>
          <Image source={toImageSource(post.image)} style={styles.previewImage} resizeMode="cover" />
          <View style={[styles.topRow, { paddingTop: insets.top + 4 }]}>
            <Pressable
              onPress={() => goBack(`/post/${postId}`)}
              style={styles.iconButton}
              accessibilityRole="button"
              accessibilityLabel="Close share">
              <Ionicons name="chevron-down" size={26} color="#FFFFFF" />
            </Pressable>
            <View style={styles.authorRow}>
              <Avatar source={users[post.author.username]?.avatar} name={post.author.username} size={30} />
              <Text style={styles.author} numberOfLines={1}>
                {post.author.username}
              </Text>
            </View>
            <View style={styles.iconButton} />
          </View>
          {post.caption ? (
            <View style={styles.captionWrap}>
              <Text style={styles.caption} numberOfLines={2}>
                {post.caption}
              </Text>
            </View>
          ) : null}
        </View>
      ) : (
        <View style={styles.preview} />
      )}

      <ShareSheet
        visible
        onClose={() => goBack(`/post/${postId}`)}
        people={people}
        onSend={sendTo}
        onCreateGroup={() => go('/direct/new')}
        onAddToStory={() => go(`/create/story?postId=${postId}`)}
        onWhatsApp={() => void whatsapp()}
        onShare={() => void systemShare()}
        onCopyLink={() => void copy()}
        subject={link}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000000' },
  preview: { height: '34%', minHeight: 220, backgroundColor: '#000000' },
  previewImage: { width: '100%', height: '100%' },
  topRow: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  author: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  captionWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  caption: { color: '#FFFFFF', fontSize: 12, lineHeight: 17 },
});
