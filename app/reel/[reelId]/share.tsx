/**
 * Share a reel — /reel/:reelId/share
 *
 * Deep link: esogram://reel/456/share
 *
 * Same options as the share sheet over the player, on a full page so the link
 * works from a notification or the browser too. Every option carries
 * https://esogram.app/reel/:reelId.
 */
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useReel } from '@/store/reelsStore';
import { useReelShare } from '@/components/reels/useReelShare';
import { ReelSheetRow } from '@/components/reels/ReelSheet';
import { REEL_COLORS, ReelPage, ReelPageHeader } from '@/components/reels/ReelPage';

export default function ReelShareScreen() {
  const { reelId: raw } = useLocalSearchParams<{ reelId?: string }>();
  const reelId = typeof raw === 'string' ? raw : '';
  const reel = useReel(reelId);
  const share = useReelShare(reel);

  return (
    <ReelPage>
      <ReelPageHeader
        title="Share"
        subtitle={reel ? `@${reel.username}` : undefined}
        fallback={`/reel/${reelId}`}
      />

      <ScrollView contentContainerStyle={styles.body}>
        {reel ? (
          <View style={styles.preview}>
            <Image
              source={typeof reel.poster === 'string' ? { uri: reel.poster } : reel.poster}
              style={styles.poster}
            />
            <View style={styles.previewBody}>
              <Text style={styles.previewUser} numberOfLines={1}>
                {reel.username}
              </Text>
              <Text style={styles.previewCaption} numberOfLines={2}>
                {reel.caption || 'Watch this reel on Esogram'}
              </Text>
              <View style={styles.previewMeta}>
                <Ionicons name="musical-note" size={11} color={REEL_COLORS.muted} />
                <Text style={styles.previewAudio} numberOfLines={1}>
                  {reel.audio.name}
                </Text>
              </View>
            </View>
          </View>
        ) : null}

        <Text style={styles.section}>Send to</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.people}>
          {share.directThreads.slice(0, 10).map((thread) => {
            const other = thread.members.find((member) => member !== share.me) ?? thread.members[0];
            const user = share.users[other];
            return (
              <Pressable
                key={thread.id}
                onPress={() => share.sendToThread(thread.id)}
                style={styles.person}
                accessibilityRole="button"
                accessibilityLabel={`Send to ${thread.title ?? other}`}>
                <Image
                  source={{ uri: thread.avatar ?? user?.avatar }}
                  style={styles.personAvatar}
                />
                <Text style={styles.personName} numberOfLines={1}>
                  {thread.title ?? other}
                </Text>
              </Pressable>
            );
          })}
          {share.directThreads.length === 0 ? (
            <Text style={styles.hint}>Start a chat to send this reel to someone.</Text>
          ) : null}
        </ScrollView>

        <ReelSheetRow
          icon={<Ionicons name="add-circle-outline" size={21} color={REEL_COLORS.text} />}
          label="Add to your story"
          onPress={share.addToStory}
        />
        <ReelSheetRow
          icon={<Ionicons name="people-outline" size={21} color={REEL_COLORS.text} />}
          label="Add to Close Friends story"
          onPress={share.addToCloseFriendsStory}
        />
        <ReelSheetRow
          icon={<Ionicons name="paper-plane-outline" size={21} color={REEL_COLORS.text} />}
          label="Send in Direct"
          onPress={share.openDirect}
        />
        <ReelSheetRow
          icon={<Ionicons name="link-outline" size={21} color={REEL_COLORS.text} />}
          label="Copy link"
          onPress={() => void share.copy()}
        />
        <ReelSheetRow
          icon={<Ionicons name="logo-whatsapp" size={21} color={REEL_COLORS.text} />}
          label="Share to WhatsApp"
          onPress={() => void share.whatsapp()}
        />
        <ReelSheetRow
          icon={<Ionicons name="at-outline" size={21} color={REEL_COLORS.text} />}
          label="Share to Threads"
          onPress={() => void share.threadsShare()}
        />
        <ReelSheetRow
          icon={<Ionicons name="gift-outline" size={21} color={REEL_COLORS.text} />}
          label="Send a gift"
          onPress={() => {
            /* Gift a reel: /post/:reelId/gift -> app/post/[postId]/gift.tsx */
            router.push(`/post/${reelId}/gift`);
          }}
        />
        <ReelSheetRow
          icon={<Ionicons name="share-outline" size={21} color={REEL_COLORS.text} />}
          label="More options"
          onPress={() => void share.systemShare()}
        />

        {share.notice ? (
          <View style={styles.notice}>
            <Text style={styles.noticeText}>{share.notice}</Text>
          </View>
        ) : null}
      </ScrollView>
    </ReelPage>
  );
}

const styles = StyleSheet.create({
  body: { padding: 16, paddingBottom: 40, maxWidth: 620, width: '100%', alignSelf: 'center' },
  preview: {
    flexDirection: 'row',
    gap: 12,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: REEL_COLORS.border,
    backgroundColor: REEL_COLORS.surface,
    padding: 8,
    marginBottom: 8,
  },
  poster: { width: 54, height: 96, borderRadius: 6, backgroundColor: '#000000' },
  previewBody: { flex: 1, justifyContent: 'center' },
  previewUser: { color: REEL_COLORS.text, fontSize: 13, fontWeight: '700' },
  previewCaption: { color: REEL_COLORS.muted, fontSize: 12, marginTop: 3, lineHeight: 17 },
  previewMeta: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 6 },
  previewAudio: { color: REEL_COLORS.muted, fontSize: 11, flexShrink: 1 },
  section: {
    color: REEL_COLORS.muted,
    fontSize: 12,
    fontWeight: '700',
    marginTop: 18,
    marginBottom: 8,
  },
  people: { marginBottom: 8 },
  person: { width: 68, alignItems: 'center', marginRight: 10 },
  personAvatar: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: REEL_COLORS.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: REEL_COLORS.border,
  },
  personName: { color: REEL_COLORS.text, fontSize: 11, marginTop: 6, maxWidth: 66 },
  hint: { color: REEL_COLORS.muted, fontSize: 13, paddingVertical: 18 },
  notice: {
    marginTop: 16,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    paddingVertical: 9,
    paddingHorizontal: 14,
    alignSelf: 'center',
  },
  noticeText: { color: '#000000', fontSize: 12, fontWeight: '600' },
});
