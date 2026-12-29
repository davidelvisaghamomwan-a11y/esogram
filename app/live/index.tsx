/**
 * TikTok-style LIVE stream viewer — /live
 *
 * Matches the 2026 dark-mode TikTok LIVE layout:
 * - Full-screen vertical stage with top host pill + #FF2856 Follow button
 * - Viewer count pill (eye icon) and close (X) button on top-right
 * - Stacked translucent live chat messages at bottom-left
 * - Floating hearts rising on the right edge
 * - Bottom bar: "Say something..." input + Gift (opens LiveGiftSheet), Share, Heart
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FloatingHearts, useFloatingHearts } from '@/components/live/FloatingHearts';
import { LiveGiftSheet } from '@/components/live/LiveGiftSheet';
import { TOUCH_TARGET } from '@/lib/layout';
import { goBack } from '@/utils/navigation';

type ChatMessage = { id: string; user: string; text: string };

export default function LiveViewerScreen() {
  const insets = useSafeAreaInsets();
  const { watch } = useLocalSearchParams<{ watch?: string }>();
  const hostName = typeof watch === 'string' && watch ? watch : 'esogram_live';

  const [following, setFollowing] = useState(false);
  const [viewerCount] = useState(1);
  const [comment, setComment] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [giftOpen, setGiftOpen] = useState(false);
  const { hearts, push, remove } = useFloatingHearts();

  const sendComment = () => {
    const text = comment.trim();
    if (!text) return;
    setMessages((prev) => [...prev.slice(-30), { id: String(Date.now()), user: 'You', text }]);
    setComment('');
  };

  const handleShare = () => {
    void Share.share({ message: `Watch @${hostName} LIVE on Esogram!` }).catch(() => {});
  };

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {/* Top Bar */}
      <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
        <View style={styles.hostPill}>
          <View style={styles.avatar}>
            <Ionicons name="person" size={18} color="#FFFFFF" />
          </View>
          <View style={styles.hostMeta}>
            <Text numberOfLines={1} style={styles.hostName}>{hostName}</Text>
            <Text style={styles.hostSub}>LIVE</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={following ? 'Following' : 'Follow'}
            onPress={() => setFollowing((v) => !v)}
            style={[styles.followBtn, following && styles.followingBtn]}>
            <Text style={styles.followText}>{following ? 'Following' : 'Follow'}</Text>
          </Pressable>
        </View>

        <View style={styles.topRight}>
          <View style={styles.viewerPill}>
            <Ionicons name="eye-outline" size={15} color="#FFFFFF" />
            <Text style={styles.viewerText}>{viewerCount}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close live"
            onPress={() => goBack('/home')}
            style={styles.closeBtn}>
            <Ionicons name="close" size={24} color="#FFFFFF" />
          </Pressable>
        </View>
      </View>

      {/* Center Stage Placeholder */}
      <View style={styles.stage}>
        <Ionicons name="videocam-outline" size={44} color="rgba(255,255,255,0.35)" />
        <Text style={styles.stageText}>Waiting for live video stream…</Text>
      </View>

      {/* Floating Hearts */}
      <View pointerEvents="none" style={[styles.heartsWrap, { bottom: insets.bottom + 76 }]}>
        <FloatingHearts hearts={hearts} onDone={remove} />
      </View>

      {/* Stacked Live Chat */}
      <View style={[styles.bottomArea, { paddingBottom: insets.bottom + 10 }]}>
        <ScrollView
          style={styles.chatList}
          contentContainerStyle={styles.chatContent}
          showsVerticalScrollIndicator={false}>
          {messages.map((item) => (
            <View key={item.id} style={styles.chatBubble}>
              <Text style={styles.chatText}>
                <Text style={styles.chatUser}>{item.user} </Text>
                {item.text}
              </Text>
            </View>
          ))}
        </ScrollView>

        {/* Bottom Action Bar */}
        <View style={styles.actionBar}>
          <View style={styles.inputWrap}>
            <TextInput
              value={comment}
              onChangeText={setComment}
              placeholder="Say something..."
              placeholderTextColor="rgba(255,255,255,0.65)"
              accessibilityLabel="Say something"
              returnKeyType="send"
              onSubmitEditing={sendComment}
              style={styles.input}
            />
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Send gift"
            onPress={() => setGiftOpen(true)}
            style={[styles.iconBtn, styles.giftBtn]}>
            <Ionicons name="gift" size={22} color="#FFFFFF" />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Share live"
            onPress={handleShare}
            style={styles.iconBtn}>
            <Ionicons name="arrow-redo-outline" size={22} color="#FFFFFF" />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Send heart"
            onPress={() => push()}
            style={styles.iconBtn}>
            <Ionicons name="heart" size={22} color="#FF2856" />
          </Pressable>
        </View>
      </View>

      <LiveGiftSheet
        visible={giftOpen}
        onClose={() => setGiftOpen(false)}
        onSend={() => setGiftOpen(false)}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    zIndex: 10,
  },
  hostPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.45)',
    borderRadius: 999,
    padding: 4,
    paddingRight: 6,
    gap: 8,
    maxWidth: '66%',
  },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hostMeta: { flexShrink: 1 },
  hostName: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  hostSub: { color: 'rgba(255,255,255,0.75)', fontSize: 10, fontWeight: '600' },
  followBtn: {
    backgroundColor: '#FF2856',
    borderRadius: 999,
    paddingHorizontal: 12,
    minHeight: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  followingBtn: { backgroundColor: 'rgba(255,255,255,0.22)' },
  followText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  topRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  viewerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(0,0,0,0.45)',
    borderRadius: 999,
    paddingHorizontal: 10,
    minHeight: 32,
  },
  viewerText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  closeBtn: {
    width: TOUCH_TARGET,
    height: TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  stageText: { color: 'rgba(255,255,255,0.55)', fontSize: 13 },
  heartsWrap: { position: 'absolute', right: 12, width: 80, height: 220 },
  bottomArea: { paddingHorizontal: 12, gap: 8 },
  chatList: { maxHeight: 160, width: '78%' },
  chatContent: { gap: 6 },
  chatBubble: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(0,0,0,0.45)',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  chatUser: { color: 'rgba(255,255,255,0.75)', fontWeight: '700' },
  chatText: { color: '#FFFFFF', fontSize: 13 },
  actionBar: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  inputWrap: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderRadius: 999,
    paddingHorizontal: 14,
    minHeight: TOUCH_TARGET,
    justifyContent: 'center',
  },
  input: { color: '#FFFFFF', fontSize: 14 },
  iconBtn: {
    width: TOUCH_TARGET,
    height: TOUCH_TARGET,
    borderRadius: TOUCH_TARGET / 2,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  giftBtn: { backgroundColor: 'rgba(255,40,86,0.85)' },
});
