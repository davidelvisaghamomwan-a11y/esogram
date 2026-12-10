/**
 * Share a post — /post/:postId/share
 *
 * Deep link: instaclone://post/123/share
 *
 * Every option uses the public link https://instaclone.app/post/:postId, so the
 * receiver opens the same post on the web or in the app:
 *   - Send in Direct: pick a thread, the post arrives as a DM card.
 *   - Add to your story: the create flow opens with this post attached.
 *   - Copy link, WhatsApp, and the system share sheet.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import {
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { usePost } from '@/store/feedStore';
import { toImageSource } from '@/lib/feed';
import { useProfileStore } from '@/store/profileStore';
import { useDmStore } from '@/store/dmStore';
import { generatePostLink } from '@/utils/deepLink';
import { go, goBack } from '@/utils/navigation';

export default function SharePostScreen() {
  const { postId: raw } = useLocalSearchParams<{ postId?: string }>();
  const postId = typeof raw === 'string' ? raw : '';
  const theme = useTheme();
  const { contentMax, safeBottom } = useLayout();

  const post = usePost(postId);
  const users = useProfileStore((state) => state.users);
  const me = useProfileStore((state) => state.me);
  const threads = useDmStore((state) => state.threads);
  const send = useDmStore((state) => state.send);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [notice, setNotice] = useState('');

  const link = generatePostLink(postId);
  const message = post
    ? `${post.author.username} on Instaclone: ${post.caption}\n${link}`
    : link;

  const flash = (text: string) => {
    setNotice(text);
    setTimeout(() => setNotice(''), 2200);
  };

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
      await Share.share({ message });
    } catch {
      flash('Could not open the share sheet.');
    }
  };

  const sendToThread = (threadId: string) => {
    send(threadId, { kind: 'post', postId });
    setPickerOpen(false);
    go(`/direct/t/${threadId}`);
  };

  const directThreads = threads.filter(
    (thread) => !thread.request && !thread.archived && !thread.blocked
  );

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable
          onPress={() => goBack(`/post/${postId}`)}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Image
            source={require('@/assets/images/arrow-left.png')}
            style={[styles.headerIcon, { tintColor: theme.text }]}
          />
        </Pressable>
        <Text style={[styles.headerTitle, { color: theme.text }]}>Share</Text>
        <View style={styles.iconButton} />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.body,
          { width: '100%', maxWidth: contentMax, alignSelf: 'center', paddingBottom: 40 },
        ]}>
        {post ? (
          <View style={[styles.preview, { borderColor: theme.border }]}>
            <Image source={toImageSource(post.image)} style={styles.previewImage} />
            <View style={styles.previewBody}>
              <Text style={[styles.previewUser, { color: theme.text }]} numberOfLines={1}>
                {post.author.username}
              </Text>
              <Text style={[styles.previewCaption, { color: theme.textMuted }]} numberOfLines={2}>
                {post.caption}
              </Text>
            </View>
          </View>
        ) : null}

        <Text style={[styles.section, { color: theme.textMuted }]}>Send to</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.peopleRow}>
          <Pressable
            onPress={() => setPickerOpen(true)}
            style={styles.person}
            accessibilityRole="button"
            accessibilityLabel="Choose a chat">
            <View style={[styles.personAvatar, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <Ionicons name="paper-plane-outline" size={22} color={theme.text} />
            </View>
            <Text style={[styles.personName, { color: theme.text }]} numberOfLines={1}>
              Direct
            </Text>
          </Pressable>
          {directThreads.slice(0, 8).map((thread) => {
            const other = thread.members.find((member) => member !== me) ?? thread.members[0];
            const user = users[other];
            return (
              <Pressable
                key={thread.id}
                onPress={() => sendToThread(thread.id)}
                style={styles.person}
                accessibilityRole="button"
                accessibilityLabel={`Send to ${thread.title ?? other}`}>
                <Image
                  source={{ uri: thread.avatar ?? user?.avatar }}
                  style={styles.personAvatar}
                />
                <Text style={[styles.personName, { color: theme.text }]} numberOfLines={1}>
                  {thread.title ?? other}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <Row
          icon="add-circle-outline"
          label="Add post to your story"
          onPress={() => go(`/create/story?postId=${postId}`)}
        />
        <Row icon="at-outline" label="Share to Threads" onPress={() => go(`/threads/share/${postId}`)} />
        <Row
          icon="logo-facebook"
          label="Share to Facebook"
          onPress={() => {
            void Linking.openURL(
              `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(generatePostLink(postId))}`
            ).catch(() => {});
          }}
        />
        <Row icon="link-outline" label="Copy link" onPress={() => void copy()} />
        <Row icon="logo-whatsapp" label="Share to WhatsApp" onPress={() => void whatsapp()} />
        <Row icon="share-outline" label="More options" onPress={() => void systemShare()} />
      </ScrollView>

      {notice ? (
        <View style={[styles.notice, { backgroundColor: theme.text }]}>
          <Text style={[styles.noticeText, { color: theme.background }]}>{notice}</Text>
        </View>
      ) : null}

      <Modal visible={pickerOpen} transparent animationType="slide" onRequestClose={() => setPickerOpen(false)}>
        <Pressable style={[styles.backdrop, { backgroundColor: theme.scrim }]} onPress={() => setPickerOpen(false)}>
          <Pressable
            style={[
              styles.sheet,
              {
                backgroundColor: theme.elevated,
                borderColor: theme.border,
                paddingBottom: 16 + safeBottom,
                maxWidth: contentMax,
              },
            ]}
            onPress={() => {}}>
            <View style={[styles.handle, { backgroundColor: theme.border }]} />
            <Text style={[styles.sheetTitle, { color: theme.text }]}>Send to</Text>
            <ScrollView style={{ maxHeight: 360 }}>
              {directThreads.map((thread) => {
                const other = thread.members.find((member) => member !== me) ?? thread.members[0];
                return (
                  <Pressable
                    key={thread.id}
                    onPress={() => sendToThread(thread.id)}
                    style={[styles.threadRow, { borderBottomColor: theme.border }]}
                    accessibilityRole="button">
                    <Image
                      source={{ uri: thread.avatar ?? users[other]?.avatar }}
                      style={styles.threadAvatar}
                    />
                    <Text style={[styles.threadName, { color: theme.text }]} numberOfLines={1}>
                      {thread.title ?? other}
                    </Text>
                    <Text style={[styles.threadSend, { color: theme.accent }]}>Send</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

function Row({
  icon,
  label,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={[styles.row, { borderBottomColor: theme.border }]}
      accessibilityRole="button"
      accessibilityLabel={label}>
      <Ionicons name={icon} size={22} color={theme.text} />
      <Text style={[styles.rowLabel, { color: theme.text }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 4,
    paddingVertical: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  headerIcon: { width: 22, height: 22, resizeMode: 'contain' },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700' },
  body: { padding: 16 },
  preview: {
    flexDirection: 'row',
    gap: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    padding: 8,
  },
  previewImage: { width: 56, height: 56, borderRadius: 6, backgroundColor: '#EFEFEF' },
  previewBody: { flex: 1, justifyContent: 'center' },
  previewUser: { fontSize: 13, fontWeight: '700' },
  previewCaption: { fontSize: 12, marginTop: 3 },
  section: { fontSize: 12, fontWeight: '700', marginTop: 20, marginBottom: 8 },
  peopleRow: { marginBottom: 12 },
  person: { width: 76, alignItems: 'center', marginRight: 8 },
  personAvatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EFEFEF',
  },
  personName: { fontSize: 11, marginTop: 6, maxWidth: 72 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 54,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowLabel: { fontSize: 15 },
  notice: {
    position: 'absolute',
    left: 24,
    right: 24,
    bottom: 28,
    borderRadius: 20,
    paddingVertical: 10,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  noticeText: { fontSize: 13, fontWeight: '600' },
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    width: '100%',
    alignSelf: 'center',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, marginBottom: 10 },
  sheetTitle: { fontSize: 15, fontWeight: '700', marginBottom: 6 },
  threadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  threadAvatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#EFEFEF' },
  threadName: { flex: 1, fontSize: 14, fontWeight: '600' },
  threadSend: { fontSize: 13, fontWeight: '700' },
});
