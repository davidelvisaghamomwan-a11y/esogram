/**
 * Shared media — esogram://direct/t/:threadId/media
 *
 * Three tabs, as on Instagram: Media (photos, videos, shared posts and reels),
 * Files (voice messages) and Links (URLs sent in the chat). Every tile opens
 * the real screen: the photo viewer, `/post/:id`, `/reel/:id` or the browser.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  Image,
  Linking,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { duration, previewOf } from '@/lib/dm/format';
import { useDmStore } from '@/store/dmStore';
import { useProfileStore } from '@/store/profileStore';
import { EmptyDm } from '@/components/dm/ui';
import { Notice, ScreenHeader, useNotice } from '@/components/profile/ui';
import { go, goBack } from '@/utils/navigation';

type Tab = 'media' | 'files' | 'links';

const URL_RE = /(https?:\/\/[^\s]+)/g;

export default function SharedMediaScreen() {
  const params = useLocalSearchParams<{ threadId?: string }>();
  const threadId = typeof params.threadId === 'string' ? params.threadId : '';
  const theme = useTheme();
  const { width, gutter, safeBottom } = useLayout();
  const posts = useProfileStore((state) => state.posts);
  const reels = useProfileStore((state) => state.reels);
  const threads = useDmStore((state) => state.threads);
  const storedMessages = useDmStore((state) => state.messages[threadId]);
  const messages = useMemo(() => storedMessages ?? [], [storedMessages]);
  const { notice, show } = useNotice();

  const [tab, setTab] = useState<Tab>('media');
  const [viewer, setViewer] = useState<{ uri: string; video: boolean } | null>(null);

  const thread = threads.find((item) => item.id === threadId);
  const tile = Math.floor((Math.min(width, 520) - gutter * 2 - 8) / 3);

  const media = useMemo(
    () => messages.filter((message) => message.kind === 'photo' || message.kind === 'video' || message.kind === 'post' || message.kind === 'reel'),
    [messages]
  );
  const voice = useMemo(() => messages.filter((message) => message.kind === 'voice'), [messages]);
  const links = useMemo(() => {
    const found: { id: string; url: string; text: string }[] = [];
    for (const message of messages) {
      const matches = (message.text ?? '').match(URL_RE);
      for (const url of matches ?? []) {
        found.push({ id: `${message.id}-${url}`, url, text: message.text ?? url });
      }
    }
    return found;
  }, [messages]);

  if (!thread) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        <ScreenHeader title="Shared media" />
        <EmptyDm
          title="Conversation not found"
          actionLabel="Open inbox"
          onAction={() => go('/direct/inbox')}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <ScreenHeader title="Shared media" />
      <View style={[styles.tabs, { borderBottomColor: theme.border }]}>
        {(['media', 'files', 'links'] as Tab[]).map((item) => (
          <Pressable
            key={item}
            onPress={() => setTab(item)}
            style={[styles.tab, tab === item ? { borderBottomColor: theme.text } : null]}
            accessibilityRole="button"
            accessibilityLabel={item}>
            <Text
              style={[
                styles.tabLabel,
                { color: tab === item ? theme.text : theme.textMuted, fontWeight: tab === item ? '700' : '500' },
              ]}>
              {item === 'media' ? 'Media' : item === 'files' ? 'Files' : 'Links'}
            </Text>
          </Pressable>
        ))}
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: gutter, paddingTop: 12, paddingBottom: safeBottom + 32 }}>
        {tab === 'media' ? (
          media.length === 0 ? (
            <EmptyDm
              icon="images-outline"
              title="No shared media"
              text="Photos, videos, posts and reels you send in this chat show here."
            />
          ) : (
            <View style={styles.grid}>
              {media.map((message) => {
                const post = message.kind === 'post' ? posts.find((item) => item.id === message.postId) : undefined;
                const reel = message.kind === 'reel' ? reels.find((item) => item.id === message.reelId) : undefined;
                const uri = message.media ?? post?.image ?? reel?.image ?? '';
                return (
                  <Pressable
                    key={message.id}
                    onPress={() => {
                      if (message.kind === 'post' && message.postId) go(`/post/${message.postId}`);
                      else if (message.kind === 'reel' && message.reelId) go(`/reel/${message.reelId}`);
                      else if (uri) setViewer({ uri, video: message.kind === 'video' });
                    }}
                    style={[styles.tile, { width: tile, height: tile, backgroundColor: theme.skeleton }]}
                    accessibilityRole="button"
                    accessibilityLabel={message.kind === 'post' || message.kind === 'reel' ? 'Open shared post' : 'View media'}>
                    {uri ? <Image source={{ uri }} style={styles.tileImage} /> : null}
                    {message.kind === 'video' ? (
                      <Ionicons name="play-circle" size={26} color="#FFFFFF" style={styles.tileBadge} />
                    ) : null}
                    {message.kind === 'post' || message.kind === 'reel' ? (
                      <Ionicons name="grid" size={20} color="#FFFFFF" style={styles.tileBadge} />
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          )
        ) : null}

        {tab === 'files' ? (
          voice.length === 0 ? (
            <EmptyDm
              icon="mic-outline"
              title="No voice messages"
              text="Voice notes you send and receive are collected here."
            />
          ) : (
            voice.map((message) => (
              <View key={message.id} style={[styles.fileRow, { borderBottomColor: theme.border }]}>
                <View style={[styles.fileIcon, { backgroundColor: theme.dmInput }]}>
                  <Ionicons name="mic" size={18} color={theme.text} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.fileTitle, { color: theme.text }]}>
                    Voice message · {duration(message.durationMs)}
                  </Text>
                  <Text style={[styles.fileSub, { color: theme.textMuted }]}>
                    {message.senderId} · {new Date(message.createdAt).toLocaleDateString()}
                  </Text>
                </View>
              </View>
            ))
          )
        ) : null}

        {tab === 'links' ? (
          links.length === 0 ? (
            <EmptyDm
              icon="link-outline"
              title="No links"
              text="Links sent in this chat appear here."
            />
          ) : (
            links.map((item) => (
              <Pressable
                key={item.id}
                onPress={() =>
                  Linking.openURL(item.url).catch(() => show('Could not open the link.'))
                }
                style={[styles.fileRow, { borderBottomColor: theme.border }]}
                accessibilityRole="link">
                <View style={[styles.fileIcon, { backgroundColor: theme.dmInput }]}>
                  <Ionicons name="link" size={18} color={theme.text} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.fileTitle, { color: theme.text }]} numberOfLines={1}>
                    {item.url.replace(/^https?:\/\//, '')}
                  </Text>
                  <Text style={[styles.fileSub, { color: theme.textMuted }]} numberOfLines={1}>
                    {previewOf(messages.find((message) => item.id.startsWith(message.id)) ?? messages[0])}
                  </Text>
                </View>
                <Ionicons name="open-outline" size={18} color={theme.textMuted} />
              </Pressable>
            ))
          )
        ) : null}

        <Pressable
          onPress={() => goBack(`/direct/t/${threadId}`)}
          style={styles.backLink}
          accessibilityRole="button">
          <Text style={{ color: theme.accent, fontWeight: '600' }}>Back to chat</Text>
        </Pressable>
      </ScrollView>

      <Modal visible={Boolean(viewer)} transparent animationType="fade" onRequestClose={() => setViewer(null)}>
        <View style={styles.viewer}>
          {viewer ? (
            <Image source={{ uri: viewer.uri }} style={StyleSheet.absoluteFill} resizeMode="contain" />
          ) : null}
          <Pressable
            onPress={() => setViewer(null)}
            style={styles.viewerClose}
            accessibilityRole="button"
            accessibilityLabel="Close">
            <Ionicons name="close" size={30} color="#FFFFFF" />
          </Pressable>
          {viewer?.video ? (
            <View style={styles.videoTag}>
              <Ionicons name="videocam" size={14} color="#FFFFFF" />
              <Text style={{ color: '#FFFFFF', fontSize: 12 }}>Video preview</Text>
            </View>
          ) : null}
        </View>
      </Modal>

      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  tabs: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: 'transparent' },
  tabLabel: { fontSize: 14 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  tile: { borderRadius: 4, overflow: 'hidden' },
  tileImage: { width: '100%', height: '100%' },
  tileBadge: { position: 'absolute', top: 6, right: 6 },
  fileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 62,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  fileIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  fileTitle: { fontSize: 14, fontWeight: '600' },
  fileSub: { fontSize: 12, marginTop: 2 },
  backLink: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: 14 },
  viewer: { flex: 1, backgroundColor: '#000000', justifyContent: 'center' },
  viewerClose: { position: 'absolute', top: 52, right: 18, width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  videoTag: {
    position: 'absolute',
    bottom: 50,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
});
