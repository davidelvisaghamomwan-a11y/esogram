/**
 * Search rows.
 *
 * Account  44 px avatar, handle, name, the reason line, Follow
 * Tag      44 px tile (top post, or the grey #), #tag, post count, Follow
 * Place    44 px photo, name, city, post count, a map button
 * Audio    44 px cover, title, artist, uses, Play and Use audio
 * Recent   56 px avatar or tile with a small X
 *
 * Every row keeps the same left edge (12 px), the same gap (12 px) and the same
 * 44 px image, so a mixed list reads as one column. Follow is the exact
 * #0095F6 fill and #EFEFEF after the tap.
 */
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useRef } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useExplorePalette } from '@/lib/exploreTheme';
import { shortCount } from '@/lib/mockSearch';
import type { RecentSearch, SearchAudio, SearchPerson, SearchPlace, SearchTag } from '@/lib/searchData';
import { VerifiedBadge } from '@/components/verified/VerifiedBadge';
import { EsogramAvatar } from '@/components/EsogramAvatar';
import { FollowPill, HashTile } from './ui';
import { partialProfileFromAuthor, usePrefetchProfile } from '@/lib/profileQueries';

/**
 * Press handlers for a row that opens on a tap and shows a sheet on a hold.
 *
 * `onLongPress` alone is unreliable on the web build with a mouse, which made
 * the row open the profile under the sheet. Press-in / press-out with a timer
 * works with a finger and a mouse, and the flag swallows the press that
 * follows the hold.
 */
function useRowPress(onShort: () => void, onLong: () => void, delay = 450) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fired = useRef(false);
  return {
    onPressIn: () => {
      fired.current = false;
      timer.current = setTimeout(() => {
        fired.current = true;
        Haptics.selectionAsync().catch(() => {});
        onLong();
      }, delay);
    },
    onPressOut: () => {
      if (timer.current) {
        clearTimeout(timer.current);
        timer.current = null;
      }
    },
    onPress: () => {
      if (fired.current) {
        fired.current = false;
        return;
      }
      onShort();
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Account                                                                    */
/* -------------------------------------------------------------------------- */

export function AccountRow({
  person,
  isMe,
  onOpen,
  onLongPress,
  onFollow,
}: {
  person: SearchPerson;
  isMe: boolean;
  onOpen: () => void;
  onLongPress: () => void;
  onFollow: () => void;
}) {
  const palette = useExplorePalette();
  const press = useRowPress(onOpen, onLongPress);
  const prefetchProfile = usePrefetchProfile();
  const personProfile = partialProfileFromAuthor({
    userId: person.id,
    username: person.username,
    displayName: person.name,
    avatar: person.avatar,
    isVerified: person.isVerified,
  });
  const state = person.isRequested ? 'requested' : person.isFollowing ? 'following' : 'follow';
  return (
    <View style={styles.row}>
      <Pressable
        {...press}
        onPressIn={() => {
          press.onPressIn();
          prefetchProfile(personProfile);
        }}
        accessibilityRole="button"
        accessibilityLabel={`Open ${person.username}`}
        style={styles.rowMain}>
        <EsogramAvatar imageUrl={person.avatar} username={person.username} size={44} />
        <View style={styles.body}>
          <View style={styles.handleRow}>
            <Text style={[styles.username, { color: palette.text }]} numberOfLines={1}>
              {person.username}
            </Text>
            <VerifiedBadge
              username={person.username}
              isVerified={person.isVerified}
              showUsername={false}
              size={13}
            />
            {person.isPrivate ? (
              <Ionicons name="lock-closed" size={11} color={palette.secondary} />
            ) : null}
          </View>
          <Text style={[styles.name, { color: palette.text }]} numberOfLines={1}>
            {person.name}
          </Text>
          <Text style={[styles.meta, { color: palette.secondary }]} numberOfLines={1}>
            {person.reason}
          </Text>
        </View>
      </Pressable>

      {isMe ? (
        <Text style={[styles.you, { color: palette.secondary }]}>You</Text>
      ) : (
        <FollowPill
          state={state}
          onPress={onFollow}
          label={person.followsYou && state === 'follow' ? 'Follow back' : undefined}
        />
      )}
    </View>
  );
}

/**
 * One reel in the Reels grid: a square cover with a play mark in the corner.
 * Two tiles to a row on the Top tab, three on the Reels tab.
 */
export function ReelTile({
  reel,
  onOpen,
}: {
  reel: { id: string; image: string; caption: string; views: number };
  onOpen: () => void;
}) {
  const palette = useExplorePalette();
  return (
    <Pressable
      onPress={onOpen}
      style={styles.reelTile}
      accessibilityRole="button"
      accessibilityLabel={`Open reel ${reel.caption || reel.id}`}>
      {reel.image ? (
        <Image source={{ uri: reel.image }} style={styles.reelImage} resizeMode="cover" />
      ) : (
        <View style={[styles.reelImage, { backgroundColor: palette.searchBg }]} />
      )}
      <View style={styles.reelPlay}>
        <Ionicons name="play" size={16} color="#FFFFFF" />
      </View>
    </Pressable>
  );
}

/** Top tab shelf: the three closest accounts, side by side. */
export function PersonCard({
  person,
  onOpen,
  onFollow,
}: {
  person: SearchPerson;
  onOpen: () => void;
  onFollow: () => void;
}) {
  const palette = useExplorePalette();
  const prefetchProfile = usePrefetchProfile();
  const personProfile = partialProfileFromAuthor({
    userId: person.id,
    username: person.username,
    displayName: person.name,
    avatar: person.avatar,
    isVerified: person.isVerified,
  });
  const state = person.isRequested ? 'requested' : person.isFollowing ? 'following' : 'follow';
  return (
    <View style={[styles.card, { borderColor: palette.border }]}>
      <Pressable
        onPress={onOpen}
        onPressIn={() => prefetchProfile(personProfile)}
        accessibilityRole="button"
        accessibilityLabel={`Open ${person.username}`}
        style={styles.cardMain}>
        <EsogramAvatar imageUrl={person.avatar} username={person.username} size={76} />
        <View style={styles.cardNameLine}>
          <Text style={[styles.cardUsername, { color: palette.text }]} numberOfLines={1}>
            {person.username}
          </Text>
          <VerifiedBadge
            username={person.username}
            isVerified={person.isVerified}
            showUsername={false}
            size={12}
          />
        </View>
        <Text style={[styles.cardName, { color: palette.secondary }]} numberOfLines={1}>
          {person.name}
        </Text>
        <Text style={[styles.cardReason, { color: palette.secondary }]} numberOfLines={2}>
          {person.reason}
        </Text>
      </Pressable>
      <FollowPill state={state} onPress={onFollow} compact />
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* Tag                                                                        */
/* -------------------------------------------------------------------------- */

export function TagRow({
  tag,
  subtitle,
  onOpen,
  onLongPress,
  onFollow,
}: {
  tag: SearchTag;
  subtitle?: string;
  onOpen: () => void;
  onLongPress: () => void;
  onFollow: () => void;
}) {
  const palette = useExplorePalette();
  const press = useRowPress(onOpen, onLongPress);
  return (
    <View style={styles.row}>
      <Pressable
        {...press}
        accessibilityRole="button"
        accessibilityLabel={`Hashtag ${tag.tag}`}
        style={styles.rowMain}>
        <HashTile image={tag.image} size={44} />
        <View style={styles.body}>
          <Text style={[styles.username, { color: palette.text }]} numberOfLines={1}>
            #{tag.tag}
          </Text>
          <Text style={[styles.meta, { color: palette.secondary }]} numberOfLines={1}>
            {shortCount(tag.postsCount)} posts
          </Text>
          <Text style={[styles.meta, { color: palette.secondary }]} numberOfLines={1}>
            {subtitle ?? 'Trending in your area'}
          </Text>
        </View>
      </Pressable>
      <FollowPill
        state={tag.isFollowing ? 'following' : 'follow'}
        onPress={onFollow}
        label={tag.isFollowing ? 'Following' : 'Follow'}
        compact
      />
    </View>
  );
}

/** A tag tile in the Top tab: photo, #name, post count. */
export function TagTile({ tag, onOpen }: { tag: SearchTag; onOpen: () => void }) {
  const palette = useExplorePalette();
  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={`Hashtag ${tag.tag}`}
      style={styles.tagTile}>
      <HashTile image={tag.image} size={62} radius={10} />
      <Text style={[styles.tagTileName, { color: palette.text }]} numberOfLines={1}>
        #{tag.tag}
      </Text>
      <Text style={[styles.tagTileCount, { color: palette.secondary }]} numberOfLines={1}>
        {shortCount(tag.postsCount)} posts
      </Text>
    </Pressable>
  );
}

/* -------------------------------------------------------------------------- */
/* Place                                                                      */
/* -------------------------------------------------------------------------- */

export function PlaceRow({
  place,
  onOpen,
  onLongPress,
  onMap,
}: {
  place: SearchPlace;
  onOpen: () => void;
  onLongPress: () => void;
  onMap: () => void;
}) {
  const palette = useExplorePalette();
  const press = useRowPress(onOpen, onLongPress);
  return (
    <View style={styles.row}>
      <Pressable
        {...press}
        accessibilityRole="button"
        accessibilityLabel={`Place ${place.name}`}
        style={styles.rowMain}>
        {place.image ? (
          <Image
            source={{ uri: place.image }}
            style={[styles.placeImage, { backgroundColor: palette.skeleton }]}
          />
        ) : (
          <View style={[styles.placeImage, { backgroundColor: palette.searchBg }]}>
            <Ionicons name="location-outline" size={20} color={palette.secondary} />
          </View>
        )}
        <View style={styles.body}>
          <Text style={[styles.username, { color: palette.text }]} numberOfLines={1}>
            {place.name}
          </Text>
          <Text style={[styles.meta, { color: palette.secondary }]} numberOfLines={1}>
            {place.city}
            {place.country && place.country !== place.city ? `, ${place.country}` : ''}
          </Text>
          <Text style={[styles.meta, { color: palette.secondary }]} numberOfLines={1}>
            {shortCount(place.postsCount)} posts
          </Text>
        </View>
      </Pressable>
      <Pressable
        onPress={onMap}
        accessibilityRole="button"
        accessibilityLabel={`Open ${place.name} in Maps`}
        hitSlop={8}
        style={[styles.mapButton, { borderColor: palette.border }]}>
        <Ionicons name="map-outline" size={18} color={palette.text} />
      </Pressable>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* Audio                                                                      */
/* -------------------------------------------------------------------------- */

export function AudioRow({
  audio,
  playing,
  onOpen,
  onPlay,
  onUse,
}: {
  audio: SearchAudio;
  playing: boolean;
  onOpen: () => void;
  onPlay: () => void;
  onUse: () => void;
}) {
  const palette = useExplorePalette();
  return (
    <View style={styles.row}>
      <Pressable
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={`Audio ${audio.name}`}
        style={styles.rowMain}>
        <View style={styles.audioCoverWrap}>
          {audio.cover ? (
            <Image
              source={{ uri: audio.cover }}
              style={[styles.audioCover, { backgroundColor: palette.skeleton }]}
            />
          ) : (
            <View style={[styles.audioCover, { backgroundColor: palette.searchBg }]}>
              <Ionicons name="musical-notes" size={18} color={palette.secondary} />
            </View>
          )}
          <View style={styles.audioBadge}>
            <Ionicons name="musical-notes" size={10} color="#FFFFFF" />
          </View>
        </View>
        <View style={styles.body}>
          <Text style={[styles.username, { color: palette.text }]} numberOfLines={1}>
            {audio.name}
          </Text>
          <Text style={[styles.meta, { color: palette.secondary }]} numberOfLines={1}>
            {audio.artist}
          </Text>
          <Text style={[styles.meta, { color: palette.secondary }]} numberOfLines={1}>
            {shortCount(audio.uses)} {audio.uses === 1 ? 'reel' : 'reels'}
          </Text>
        </View>
      </Pressable>

      <View style={styles.audioActions}>
        <Pressable
          onPress={onPlay}
          disabled={!audio.previewUrl}
          accessibilityRole="button"
          accessibilityLabel={playing ? `Pause ${audio.name}` : `Play ${audio.name}`}
          hitSlop={6}
          style={[styles.playButton, { borderColor: palette.border }]}>
          <Ionicons
            name={playing ? 'pause' : 'play'}
            size={16}
            color={audio.previewUrl ? palette.text : palette.secondary}
          />
        </Pressable>
        <Pressable
          onPress={onUse}
          accessibilityRole="button"
          accessibilityLabel={`Use audio ${audio.name}`}
          style={[styles.useAudio, { borderColor: palette.border }]}>
          <Text style={[styles.useAudioText, { color: palette.text }]}>Use audio</Text>
        </Pressable>
      </View>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* Recent                                                                     */
/* -------------------------------------------------------------------------- */

/** One recent row. 56 px avatar or tile, a label, and the small X. */
export function RecentChip({
  item,
  onOpen,
  onRemove,
}: {
  item: RecentSearch;
  onOpen: () => void;
  onRemove: () => void;
}) {
  const palette = useExplorePalette();
  const tile = item.kind === 'tag' || item.kind === 'place' || item.kind === 'audio';
  return (
    <View style={styles.recentWrap}>
      <Pressable
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={`Search ${item.label} again`}
        style={styles.recentMain}>
        {item.image ? (
          <Image
            source={{ uri: item.image }}
            style={[
              styles.recentImage,
              tile ? styles.recentSquare : null,
              { backgroundColor: palette.skeleton },
            ]}
          />
        ) : (
          <View
            style={[
              styles.recentImage,
              tile ? styles.recentSquare : null,
              styles.recentFallback,
              { backgroundColor: palette.searchBg },
            ]}>
            <Ionicons
              name={
                item.kind === 'tag'
                  ? 'pricetag-outline'
                  : item.kind === 'place'
                    ? 'location-outline'
                    : 'person-outline'
              }
              size={20}
              color={palette.secondary}
            />
          </View>
        )}
        <Text style={[styles.recentLabel, { color: palette.text }]} numberOfLines={1}>
          {item.label}
        </Text>
        <Text style={[styles.recentSubtitle, { color: palette.secondary }]} numberOfLines={1}>
          {item.subtitle || (item.kind === 'tag' ? 'Hashtag' : '')}
        </Text>
      </Pressable>

      <Pressable
        onPress={() => {
          Haptics.selectionAsync().catch(() => {});
          onRemove();
        }}
        accessibilityRole="button"
        accessibilityLabel={`Remove ${item.label} from recent searches`}
        hitSlop={8}
        style={[styles.recentRemove, { backgroundColor: palette.text }]}>
        <Ionicons name="close" size={11} color={palette.background} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  reelTile: { width: '32.4%', aspectRatio: 1, borderRadius: 4, overflow: 'hidden' },
  reelImage: { width: '100%', height: '100%' },
  reelPlay: {
    position: 'absolute',
    left: 6,
    bottom: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 60,
  },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minWidth: 0 },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  body: { flex: 1, minWidth: 0 },
  handleRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  username: { fontSize: 14, fontWeight: '700', flexShrink: 1, minWidth: 0 },
  name: { fontSize: 14, marginTop: 1 },
  meta: { fontSize: 12, marginTop: 1 },
  you: { fontSize: 13, fontWeight: '600' },

  card: {
    width: 144,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    gap: 8,
    alignItems: 'center',
  },
  cardMain: { alignItems: 'center', gap: 3, width: '100%' },
  cardAvatar: { width: 76, height: 76, borderRadius: 38 },
  cardNameLine: { flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '100%', minWidth: 0 },
  cardUsername: { fontSize: 14, fontWeight: '700', flexShrink: 1, minWidth: 0 },
  cardName: { fontSize: 13 },
  cardReason: { fontSize: 11, textAlign: 'center', lineHeight: 15, minHeight: 30 },

  tagTile: { width: '31%', alignItems: 'center', gap: 3, paddingVertical: 6 },
  tagTileName: { fontSize: 13, fontWeight: '700', maxWidth: '100%' },
  tagTileCount: { fontSize: 11 },

  placeImage: { width: 44, height: 44, borderRadius: 8 },
  mapButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },

  audioCoverWrap: { position: 'relative' },
  audioCover: { width: 44, height: 44, borderRadius: 8 },
  audioBadge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: 'rgba(0,0,0,0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  audioActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  playButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  useAudio: {
    minHeight: 32,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  useAudioText: { fontSize: 12, fontWeight: '700' },

  recentWrap: { width: 76, alignItems: 'center' },
  recentMain: { alignItems: 'center', gap: 3, width: '100%' },
  recentImage: { width: 56, height: 56, borderRadius: 28 },
  recentSquare: { borderRadius: 12 },
  recentFallback: { alignItems: 'center', justifyContent: 'center' },
  recentLabel: { fontSize: 12, fontWeight: '600', maxWidth: '100%', textAlign: 'center' },
  recentSubtitle: { fontSize: 10, maxWidth: '100%', textAlign: 'center' },
  recentRemove: {
    position: 'absolute',
    top: 0,
    right: -2,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
