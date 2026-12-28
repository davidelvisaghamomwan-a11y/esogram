import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { editorChromeColors as chrome } from '@/lib/theme';
import { fonts2026 } from '@/src/theme/fonts2026';
import type { ThreadRow } from '@/lib/dmApi';
import { EditorWhiteSheet } from './editorSheets';

export function ShareEditorSheet({ close, searching, toggleSearch, query, setQuery, recipients, avatar, busy,
  sent, clean, status, download, post, story, send, external, canExternal }: {
  close: () => void; searching: boolean; toggleSearch: () => void; query: string; setQuery: (value: string) => void;
  recipients: ThreadRow[]; avatar?: string; busy: boolean; sent: ReadonlySet<string>; clean: boolean;
  status?: string;
  download: () => void; post: () => void; story: () => void; send: (id: string) => void;
  external?: () => void; canExternal?: boolean;
}) {
  const watermarkedLabel = 'Download posts with watermark';
  const postLabel = clean ? 'Download without watermark' : 'Post to download without watermark';
  const storyLabel = 'Post to Story to download without watermark';
  const matching = recipients.filter((row) => row.peer?.username?.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <EditorWhiteSheet canvasInteraction title="Share" close={close} shareLayout accessory={
      <Pressable accessibilityRole="button" accessibilityLabel="Search recipients" accessibilityState={{ expanded: searching }}
        onPress={toggleSearch} style={styles.searchButton}>
        <Ionicons name="search-outline" size={26} color={chrome.actionText} />
      </Pressable>
    }>
      {searching ? <TextInput value={query} onChangeText={setQuery} autoFocus accessibilityLabel="Find a conversation"
        placeholder="Search conversations" placeholderTextColor={chrome.shareSecondary} style={[styles.card, styles.search]} /> : null}
      <View style={styles.card}>
        <Pressable accessibilityRole="button" disabled={busy} style={styles.action} accessibilityLabel={watermarkedLabel} onPress={download}>
          <Ionicons name="download-outline" size={22} color={chrome.actionText} />
          <Text style={styles.label}>{watermarkedLabel}</Text>
        </Pressable>
        {canExternal && external ? <Pressable accessibilityRole="button" disabled={busy} style={styles.action} accessibilityLabel="Open in another app" onPress={external}>
          <Ionicons name="open-outline" size={22} color={chrome.actionText} />
          <Text style={styles.label}>Open in another app</Text>
        </Pressable> : null}
      </View>
      <View style={styles.card}>
        <Pressable accessibilityRole="button" disabled={busy} style={styles.action} accessibilityLabel={postLabel} onPress={post}>
          <Ionicons name="sparkles-outline" size={22} color={chrome.actionText} />
          <Text style={styles.label}>{postLabel}</Text>
        </Pressable>
        {!clean ? <Pressable accessibilityRole="button" disabled={busy} style={styles.action} accessibilityLabel={storyLabel} onPress={story}>
          {avatar ? <Image source={{ uri: avatar }} style={styles.storyAvatar} /> : <Ionicons name="person-circle-outline" size={24} color={chrome.actionText} />}
          <Text style={styles.label}>{storyLabel}</Text>
        </Pressable> : null}
      </View>
      {status ? <Text accessibilityLiveRegion="polite" style={styles.status}>{status}</Text> : null}
      {matching.length ? <View style={styles.card}>
        {matching.map(({ id, peer }) => {
          const delivered = sent.has(id);
          return <View key={id} style={styles.recipient}>
            {peer?.avatar_url ? <Image source={{ uri: peer.avatar_url }} style={styles.avatar} /> :
              <Ionicons name="person-circle-outline" size={40} color={chrome.shareAvatarPlaceholder} />}
            <Text style={styles.label} numberOfLines={1}>{peer?.username}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={`${delivered ? 'Sent to' : 'Send to'} ${peer?.username}`}
              accessibilityState={{ disabled: busy || delivered }} disabled={busy || delivered}
              hitSlop={4} style={[styles.send, delivered && styles.sent]} onPress={() => send(id)}>
              <Text style={[styles.sendLabel, delivered && styles.sentLabel]}>{delivered ? 'Sent' : 'Send'}</Text>
            </Pressable>
          </View>;
        })}
      </View> : null}
    </EditorWhiteSheet>
  );
}
const styles = StyleSheet.create({
  card: { backgroundColor: chrome.shareCard, borderRadius: 20, overflow: 'hidden' },
  searchButton: { minHeight: 48, justifyContent: 'center', alignItems: 'center' },
  search: { padding: 12, color: chrome.actionText },
  action: { flexDirection: 'row', alignItems: 'center', minHeight: 60, paddingHorizontal: 20, paddingVertical: 16, gap: 18 },
  label: { flex: 1, color: chrome.actionText, fontSize: 16, fontFamily: fonts2026.sansSemiBold },
  recipient: { flexDirection: 'row', alignItems: 'center', minHeight: 62, padding: 12, gap: 10 },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  storyAvatar: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: chrome.shareStoryRing },
  send: { backgroundColor: chrome.primary, minWidth: 84, minHeight: 40, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  sent: { backgroundColor: chrome.shareSent },
  sendLabel: { color: chrome.text, fontSize: 15, fontFamily: fonts2026.sansSemiBold },
  sentLabel: { color: chrome.shareSecondary },
  status: { color: chrome.shareSecondary, paddingHorizontal: 12, fontSize: 13 },
});
