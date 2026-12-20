/**
 * Reshare a reel to a story — /reel/:reelId/reshare
 *
 * Deep link: esogram://reel/456/reshare
 *
 * A full-screen preview of the reel with the top gradient overlay. The reel
 * card shows the author and the caption, as the story viewer will show it.
 * "Your story" opens the story editor on the reel poster with a link sticker
 * that points at the reel, so the published story carries the reel with it.
 * `?audience=close_friends` publishes to the Close Friends list instead.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { useLocalSearchParams } from 'expo-router';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useProfileStore } from '@/store/profileStore';
import { useReel } from '@/store/reelsStore';
import type { MediaSource } from '@/lib/feed';
import { formatCount } from '@/lib/reels';
import { ReelScrim } from '@/components/reels/ReelScrim';
import { generateReelLink } from '@/utils/deepLink';
import { openCreateStoryFlow } from '@/src/navigation/createFlow';
import { go, goBack } from '@/utils/navigation';

/** A poster can be a URL string, a bundled asset or `{ uri }`. */
function posterUri(poster: MediaSource | undefined): string {
  if (typeof poster === 'string') return poster;
  if (typeof poster === 'number') return '';
  return poster?.uri ?? '';
}

export default function ReelReshareScreen() {
  const { reelId: raw, audience } = useLocalSearchParams<{
    reelId?: string;
    audience?: string;
  }>();
  const reelId = typeof raw === 'string' ? raw : '';
  const closeFriends = audience === 'close_friends';
  const reel = useReel(reelId);
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const users = useProfileStore((state) => state.users);
  const poster = posterUri(reel?.poster);
  const avatar = posterUri(reel ? (users[reel.username]?.avatar ?? reel.avatar) : undefined);

  const openEditor = () => {
    if (!reel || !poster) return;
    openCreateStoryFlow(
      [
        {
          id: `reshare-${reel.id}`,
          uri: poster,
          type: 'photo',
          width: 1080,
          height: 1920,
          duration: 0,
          creationTime: Date.now(),
        },
      ],
      { audience: closeFriends ? 'CLOSE_FRIENDS' : 'EVERYONE' }
    );
  };

  if (!reel) {
    return (
      <View style={[styles.root, styles.empty]}>
        <StatusBar style="light" />
        <Text style={styles.emptyTitle}>This reel is not available</Text>
        <Pressable
          onPress={() => goBack('/reels')}
          style={styles.primary}
          accessibilityRole="button"
          accessibilityLabel="Go back">
          <Text style={styles.primaryText}>Go back</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <StatusBar style="light" />

      {poster ? (
        <Image source={{ uri: poster }} style={StyleSheet.absoluteFill} contentFit="cover" />
      ) : null}

      {/* The top gradient keeps the header legible over the poster. */}
      <ReelScrim edge="top" height={insets.top + 140} maxOpacity={0.65} />
      <ReelScrim edge="bottom" height={Math.round(height * 0.42)} maxOpacity={0.75} />

      <View style={[styles.topBar, { paddingTop: insets.top + 4 }]}>
        <Pressable
          onPress={() => goBack(`/reel/${reelId}`)}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={28} color="#FFFFFF" />
        </Pressable>
        <Text style={styles.topTitle}>Reshare</Text>
        <View style={styles.iconButton} />
      </View>

      <View style={styles.cardWrap} pointerEvents="box-none">
        <View style={styles.card}>
          <View style={styles.cardHead}>
            {avatar ? <Image source={{ uri: avatar }} style={styles.avatar} contentFit="cover" /> : null}
            <Text style={styles.cardUser} numberOfLines={1}>
              {reel.username}
            </Text>
            <Text style={styles.cardViews}>{formatCount(reel.views)} views</Text>
          </View>
          <Text style={styles.cardCaption} numberOfLines={3}>
            {reel.caption || 'Watch this reel on Esogram'}
          </Text>
          <View style={styles.cardLink}>
            <Ionicons name="link" size={14} color="#FFFFFF" />
            <Text style={styles.cardLinkText}>{closeFriends ? 'Close Friends · View reel' : 'View reel'}</Text>
          </View>
        </View>
      </View>

      <View style={[styles.actions, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        <Text style={styles.hint}>
          {closeFriends
            ? 'Only your Close Friends list will see this story.'
            : 'This story carries the reel and its link.'}
        </Text>
        <Pressable
          onPress={openEditor}
          disabled={!poster}
          style={[styles.primary, !poster ? styles.disabled : null]}
          accessibilityRole="button"
          accessibilityLabel={closeFriends ? 'Share to Close Friends story' : 'Share to your story'}>
          <Text style={styles.primaryText}>
            {closeFriends ? 'Share to Close Friends' : 'Share to your story'}
          </Text>
        </Pressable>
        <Pressable
          onPress={() => go(`/direct/new?reelId=${encodeURIComponent(reel.id)}`)}
          style={styles.secondary}
          accessibilityRole="button"
          accessibilityLabel="Send reel in Direct">
          <Ionicons name="paper-plane-outline" size={18} color="#FFFFFF" />
          <Text style={styles.secondaryText}>Send in Direct</Text>
        </Pressable>
        <Text style={styles.link} numberOfLines={1}>
          {generateReelLink(reel.id)}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
  empty: { alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
  emptyTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '700' },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  iconButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  topTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '700' },
  cardWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
  card: {
    width: '100%',
    maxWidth: 320,
    borderRadius: 16,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.35)',
    padding: 14,
    gap: 10,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  avatar: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#262626' },
  cardUser: { color: '#FFFFFF', fontSize: 14, fontWeight: '700', flexShrink: 1 },
  cardViews: { color: 'rgba(255,255,255,0.75)', fontSize: 11, marginLeft: 'auto' },
  cardCaption: { color: '#FFFFFF', fontSize: 13, lineHeight: 18 },
  cardLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.22)',
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  cardLinkText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
  actions: { paddingHorizontal: 24, gap: 10 },
  hint: { color: 'rgba(255,255,255,0.75)', fontSize: 12, textAlign: 'center' },
  primary: {
    minHeight: 48,
    borderRadius: 24,
    backgroundColor: '#0095F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  disabled: { opacity: 0.5 },
  secondary: {
    minHeight: 48,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  secondaryText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
  link: { color: 'rgba(255,255,255,0.55)', fontSize: 11, textAlign: 'center' },
});
