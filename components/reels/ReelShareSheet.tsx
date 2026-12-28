/**
 * The share sheet over the player.
 *
 * People first (one tap sends the reel into that chat), then the link options.
 * It uses the same hook as `/reel/:id/share`, so both show the same link.
 */
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SaveToPlaylistSheet } from '@/components/SaveToPlaylistSheet';
import { go } from '@/utils/navigation';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import type { Reel } from '@/lib/reels';
import { ReelSheet, ReelSheetRow } from './ReelSheet';
import { useReelShare } from './useReelShare';

type Props = {
  visible: boolean;
  reel: Reel | undefined;
  onClose: () => void;
};

export function ReelShareSheet({ visible, reel, onClose }: Props) {
  const share = useReelShare(reel);
  const [playlistOpen, setPlaylistOpen] = useState(false);
  const canReuse = Boolean(reel && (reel.allowReuse === true || reel.username === share.me));

  return (
    <>
    <ReelSheet visible={visible && !playlistOpen} onClose={onClose} title="Share reel">
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.people}
        style={styles.peopleRow}>
        {share.directThreads.slice(0, 10).map((thread) => {
          const other = thread.members.find((member) => member !== share.me) ?? thread.members[0];
          const user = share.users[other];
          return (
            <Pressable
              key={thread.id}
              onPress={() => {
                share.sendToThread(thread.id);
                onClose();
              }}
              style={styles.person}
              accessibilityRole="button"
              accessibilityLabel={`Send to ${thread.title ?? other}`}>
              <Image source={{ uri: thread.avatar ?? user?.avatar }} style={styles.personAvatar} />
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

      {reel ? (
        <ReelSheetRow
          icon={<Ionicons name="bookmark-outline" size={21} color="#FFFFFF" />}
          label="Save to playlist"
          onPress={() => setPlaylistOpen(true)}
        />
      ) : null}
      {reel && canReuse && reel.mediaKind !== 'image' ? (
        <>
          <ReelSheetRow
            icon={<Ionicons name="people-outline" size={21} color="#FFFFFF" />}
            label="Duet"
            onPress={() => {
              onClose();
              go(`/create-flow/duet?mode=duet&postId=${encodeURIComponent(reel.id)}`);
            }}
          />
          <ReelSheetRow
            icon={<Ionicons name="git-merge-outline" size={21} color="#FFFFFF" />}
            label="Stitch"
            onPress={() => {
              onClose();
              go(`/create-flow/duet?mode=stitch&postId=${encodeURIComponent(reel.id)}`);
            }}
          />
        </>
      ) : null}
      <ReelSheetRow
        icon={<Ionicons name="add-circle-outline" size={21} color="#FFFFFF" />}
        label="Add to your story"
        onPress={() => {
          onClose();
          share.addToStory();
        }}
      />
      <ReelSheetRow
        icon={<Ionicons name="people-outline" size={21} color="#FFFFFF" />}
        label="Add to Close Friends story"
        onPress={() => {
          onClose();
          share.addToCloseFriendsStory();
        }}
      />
      <ReelSheetRow
        icon={<Ionicons name="paper-plane-outline" size={21} color="#FFFFFF" />}
        label="Send in Direct"
        onPress={() => {
          onClose();
          share.openDirect();
        }}
      />
      <ReelSheetRow
        icon={<Ionicons name="link-outline" size={21} color="#FFFFFF" />}
        label="Copy link"
        onPress={() => void share.copy()}
      />
      <ReelSheetRow
        icon={<Ionicons name="logo-whatsapp" size={21} color="#FFFFFF" />}
        label="Share to WhatsApp"
        onPress={() => void share.whatsapp()}
      />
      <ReelSheetRow
        icon={<Ionicons name="at-outline" size={21} color="#FFFFFF" />}
        label="Share to Threads"
        onPress={() => void share.threadsShare()}
      />
      <ReelSheetRow
        icon={<Ionicons name="share-outline" size={21} color="#FFFFFF" />}
        label="More options"
        onPress={() => void share.systemShare()}
      />

      {share.notice ? (
        <View style={styles.notice}>
          <Text style={styles.noticeText}>{share.notice}</Text>
        </View>
      ) : null}
    </ReelSheet>
    {reel ? (
      <SaveToPlaylistSheet
        visible={playlistOpen}
        postId={reel.id}
        onClose={() => setPlaylistOpen(false)}
      />
    ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  peopleRow: { marginBottom: 8 },
  people: { gap: 12, paddingVertical: 6 },
  person: { width: 68, alignItems: 'center' },
  personAvatar: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: '#262626',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#3C3C3C',
  },
  personName: { color: '#FFFFFF', fontSize: 11, marginTop: 6, maxWidth: 66 },
  hint: { color: '#D3D3D3', fontSize: 13, paddingVertical: 18 },
  notice: {
    marginTop: 12,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    paddingVertical: 9,
    paddingHorizontal: 14,
    alignSelf: 'center',
  },
  noticeText: { color: '#000000', fontSize: 12, fontWeight: '600' },
});
