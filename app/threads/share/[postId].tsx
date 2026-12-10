/**
 * Share to Threads — /threads/share/:postId
 *   instaclone://threads/share/123
 *
 * Shows the post image and caption, with a Threads-length counter. Post writes
 * a Threads row (mock) and returns to the post with a toast.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Image, Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useProfileStore } from '@/store/profileStore';
import { useFeedStore } from '@/store/feedStore';
import { toImageSource } from '@/lib/feed';
import { generatePostLink } from '@/utils/deepLink';
import { go, goBack } from '@/utils/navigation';

export default function ThreadsShareScreen() {
  const theme = useTheme();
  const { postId: raw } = useLocalSearchParams<{ postId?: string }>();
  const postId = typeof raw === 'string' ? raw : '';
  const posts = useProfileStore((state) => state.posts);
  const feedPosts = useFeedStore((state) => state.posts);
  const profilePost = posts.find((post) => post.id === postId);
  const feedPost = feedPosts.find((post) => post.id === postId);
  const image = profilePost?.image ?? feedPost?.image;
  const initialCaption = profilePost?.caption ?? feedPost?.caption ?? '';
  const [caption, setCaption] = useState(initialCaption);
  const [shared, setShared] = useState(false);
  const link = useMemo(() => generatePostLink(postId), [postId]);

  const share = () => {
    setShared(true);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    // POST /threads/share { postId, caption }
    setTimeout(() => go(`/post/${postId}`), 450);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable onPress={() => goBack(`/post/${postId}`)} style={styles.icon} accessibilityLabel="Close">
          <Ionicons name="close" size={25} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Share to Threads</Text>
        <View style={styles.icon} />
      </View>

      <View style={styles.body}>
        <View style={styles.authorRow}>
          <View style={[styles.avatar, { backgroundColor: theme.surface }]}>
            <Ionicons name="person" size={18} color={theme.text} />
          </View>
          <Text style={[styles.author, { color: theme.text }]}>alex_travels</Text>
          <Text style={[styles.counter, { color: theme.textMuted }]}>{caption.length}/500</Text>
        </View>
        <TextInput
          value={caption}
          onChangeText={(value) => setCaption(value.slice(0, 500))}
          multiline
          placeholder="Say something about this…"
          placeholderTextColor={theme.textMuted}
          style={[styles.input, { color: theme.text, borderColor: theme.border }]}
          accessibilityLabel="Threads caption"
        />
        {image ? <Image source={typeof image === 'string' ? { uri: image } : toImageSource(image)} style={styles.image} /> : <View style={[styles.image, { backgroundColor: theme.surface }]} />}

        <Pressable
          onPress={() => {
            void Clipboard.setStringAsync(link);
          }}
          style={[styles.linkRow, { borderColor: theme.border }]}
          accessibilityRole="button">
          <Ionicons name="link-outline" size={18} color={theme.text} />
          <Text style={[styles.linkText, { color: theme.text }]} numberOfLines={1}>{link}</Text>
          <Text style={[styles.copy, { color: theme.accent }]}>Copy</Text>
        </Pressable>

        <Pressable
          onPress={share}
          disabled={shared}
          style={[styles.button, shared ? styles.doneButton : null]}
          accessibilityRole="button"
          accessibilityLabel="Post to Threads">
          <Text style={styles.buttonText}>{shared ? 'Shared to Threads' : 'Post to Threads'}</Text>
        </Pressable>

        <View style={styles.otherRow}>
          <Pressable
            onPress={() => Linking.openURL(`https://wa.me/?text=${encodeURIComponent(`${caption}\n${link}`)}`).catch(() => {})}
            style={[styles.other, { borderColor: theme.border }]}
            accessibilityRole="button">
            <Ionicons name="logo-whatsapp" size={18} color={theme.text} />
            <Text style={[styles.otherText, { color: theme.text }]}>WhatsApp</Text>
          </Pressable>
          <Pressable
            onPress={() => go(`/post/${postId}/share`)}
            style={[styles.other, { borderColor: theme.border }]}
            accessibilityRole="button">
            <Ionicons name="share-outline" size={18} color={theme.text} />
            <Text style={[styles.otherText, { color: theme.text }]}>More</Text>
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  icon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700' },
  body: { padding: 16, gap: 12 },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  avatar: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  author: { flex: 1, fontSize: 14, fontWeight: '700' },
  counter: { fontSize: 11 },
  input: { minHeight: 70, borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, padding: 12, fontSize: 15, textAlignVertical: 'top' },
  image: { width: '100%', height: 220, borderRadius: 10 },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, padding: 10 },
  linkText: { flex: 1, fontSize: 12 },
  copy: { fontSize: 12, fontWeight: '700' },
  button: { minHeight: 48, borderRadius: 10, backgroundColor: '#000000', alignItems: 'center', justifyContent: 'center' },
  doneButton: { backgroundColor: '#737373' },
  buttonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  otherRow: { flexDirection: 'row', gap: 8 },
  other: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1, borderRadius: 10, minHeight: 44 },
  otherText: { fontSize: 13, fontWeight: '600' },
});
