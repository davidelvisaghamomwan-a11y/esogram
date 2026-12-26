/**
 * The bottom-left reel block, in the Instagram order:
 *
 *   [avatar] username [Follow / Following]
 *   caption (up to two lines, tap to expand; hashtags and mentions open their pages)
 *   [avatar] username and X others commented
 *   [♪ audio name • artist] [👤 X people]
 *
 * Every line stops before the right-hand action rail (with room reserved for the rail),
 * and the bottom scrim plus text shadows keep white text readable on any frame.
 */
import { truncateCharacters } from '@/lib/textLimits';
import { Ionicons } from '@expo/vector-icons';
import { UseEditorTemplate } from '@/components/posts/UseEditorTemplate';
import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { EsogramAvatar } from '@/components/EsogramAvatar';
import { lightHaptic } from '@/lib/haptics';
import { StoryRing } from '@/components/story/StoryRing';
import { VerifiedBadge } from '@/components/verified/VerifiedBadge';
import { formatCount, type Reel, type ReelTagPin } from '@/lib/reels';
import { useProfileStore } from '@/store/profileStore';
import { usePrivateStore } from '@/store/privateStore';
import { useReelComments } from '@/store/reelsStore';
import { useNetworkStatus } from '@/lib/hooks/useNetworkStatus';
import { parseCaption, hashtagRoute } from '@/lib/postText';
import { partialProfileFromAuthor, profileRoute } from '@/lib/profileQueries';
import { go } from '@/utils/navigation';
import { fonts2026 } from '@/src/theme/fonts2026';

type Props = {
  reel: Reel;
  following: boolean;
  /** Bottom of the block, above the progress line and tab bar. */
  bottom: number;
  onGift?: () => void;
  onFollow: () => void;
  onOpenProfile: () => void;
  onComments: () => void;
  onAudio: () => void;
  onPeople: () => void;
  onLocation: () => void;
  /** Profile viewer: caption links and place stay on the same reel. */
  lockLinks?: boolean;
};

function uniqueTaggedPeople(pins: ReelTagPin[] | undefined): ReelTagPin[] {
  const seen = new Set<string>();
  const list: ReelTagPin[] = [];
  for (const pin of pins ?? []) {
    const username = String(pin?.username ?? '').trim();
    if (!username) continue;
    const key = username.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    list.push({ ...pin, username });
  }
  return list;
}

export function ReelInfo({
  reel,
  following,
  bottom,
  onGift,
  onFollow,
  onOpenProfile,
  onComments,
  onAudio,
  onPeople,
  onLocation,
  lockLinks = false,
}: Props) {
  const { height } = useWindowDimensions();
  const { offline, checked } = useNetworkStatus();
  const users = useProfileStore((state) => state.users);
  const me = useProfileStore((state) => state.me);
  const requested = usePrivateStore((state) => state.requested.includes(reel.username));
  const comments = useReelComments(reel.id);
  const [expanded, setExpanded] = useState(false);
  const isMine = reel.username === me;
  const totalComments = Math.max(Number(reel.comments ?? 0), comments.length);

  useEffect(() => {
    setExpanded(false);
  }, [reel.id]);

  const handleFollow = () => {
    if (offline || !checked) {
      Alert.alert('You are offline', 'Connect to the internet to follow this account.');
      return;
    }
    lightHaptic();
    onFollow();
  };

  const author = users[reel.username];
  const avatarUrl = author?.avatar || reel.avatar;

  const caption = reel.caption ?? '';
  const segments = useMemo(() => parseCaption(expanded ? caption : truncateCharacters(caption, 100)), [caption, expanded]);

  const latestComment = comments.reduce<typeof comments[number] | undefined>((latest, item) => {
    if (!latest) return item;
    return String(item.createdAt ?? '') >= String(latest.createdAt ?? '') ? item : latest;
  }, undefined);
  const previewUsername = latestComment?.username || reel.commentPreview?.username || '';
  const previewUser = previewUsername ? users[previewUsername] : undefined;
  const previewAvatar =
    previewUser?.avatar || reel.commentPreview?.avatarUrl || '';
  const otherComments = Math.max(0, totalComments - 1);

  const taggedPeople = useMemo(() => uniqueTaggedPeople(reel.tagPins), [reel.tagPins]);
  // Every reel has an audio id now: the creator's original sound or a song.
  // The pill opens the audio page for that exact id, from Reels and profile.
  const audioText = reel.audio?.isOriginal
    ? `${reel.audio.artist || reel.username} · Original audio`
    : reel.audio?.name
      ? `${reel.audio.name}${reel.audio.artist ? ` • ${reel.audio.artist}` : ''}`
      : '';

  const openMention = (username: string) => {
    if (lockLinks) return;
    const profile = users[username];
    go(profileRoute(partialProfileFromAuthor({
      userId: profile?.id,
      username,
      displayName: profile?.displayName,
      avatar: profile?.avatar,
      isVerified: profile?.isVerified,
    })));
  };

  return (<>
    {expanded ? (
      <Pressable style={[StyleSheet.absoluteFill, { zIndex: 2 }]} accessibilityRole="button"
        accessibilityLabel="Close expanded caption" onPress={() => setExpanded(false)} />
    ) : null}

    <View style={[styles.wrap, { bottom, right: 66 }]}>
      {onGift ? (
        <Pressable onPress={onGift} style={styles.giftPill} touchSize={44} accessibilityRole="button">
          <Ionicons name="gift-outline" size={15} color="#151515" />
          <Text style={styles.giftLabel}>Send gift</Text>
        </Pressable>
      ) : null}
      {/* 1. Avatar + username + Follow / Following */}
      <View style={styles.ownerRow}>
        <Pressable
          onPress={onOpenProfile}
          accessibilityRole="button"
          accessibilityLabel={`Open ${reel.username}`}
          hitSlop={4}>
          <StoryRing size={38} thickness={2} gap={1.5} backgroundColor="#000000">
            <EsogramAvatar imageUrl={avatarUrl as string} username={reel.username} size={30} />
          </StoryRing>
        </Pressable>

        <View style={styles.ownerNameLine}>
          <Pressable
            onPress={onOpenProfile}
            accessibilityRole="button"
            accessibilityLabel={`Open ${reel.username} profile`}
            style={styles.ownerNamePress}
            hitSlop={4}>
            <Text style={styles.username} numberOfLines={1}>
              {reel.username}
            </Text>
          </Pressable>
          <VerifiedBadge
            username={reel.username}
            isVerified={Boolean(author?.isVerified || reel.isVerified)}
            showUsername={false}
            size={14}
          />
        </View>
        {(reel.privacyLabels ?? []).map((label) => (
          <View key={label} style={styles.privacyPill} accessibilityLabel={`${label} label`}>
            <Text style={styles.privacyPillText}>{label}</Text>
          </View>
        ))}

        {!isMine ? (
          <Pressable
            onPress={handleFollow}
            style={[
              styles.followPill,
              (following || requested) && styles.followPillMuted,
              (offline || !checked) && styles.followPillOffline,
            ]}
            accessibilityRole="button"
            accessibilityState={{ disabled: offline || !checked, selected: following || requested }}
            accessibilityLabel={following ? `Unfollow ${reel.username}` : requested ? `Follow request sent to ${reel.username}` : `Follow ${reel.username}`}
            touchSize={32}>
            <Text style={styles.followText}>
              {following ? 'Following' : requested ? 'Requested' : 'Follow'}
            </Text>
          </Pressable>
        ) : null}
      </View>

      {/* 2. Compact caption with "..." until tapped; links stay tappable. */}
      {caption ? (
        <ScrollView scrollEnabled={expanded} nestedScrollEnabled style={expanded ? { maxHeight: height * 0.45, backgroundColor: 'rgba(0,0,0,0.65)', borderRadius: 8 } : undefined}>
        <Text
          style={styles.caption}
          numberOfLines={expanded ? undefined : 2}
          ellipsizeMode="tail"
          onPress={() => setExpanded((value) => !value)}
          suppressHighlighting
          accessibilityRole="button"
          accessibilityLabel={expanded ? 'Collapse caption' : `Caption: ${caption}. Tap to read the full caption`}>
          {segments.map((segment) => {
            if (segment.type === 'text') {
              return <Text key={segment.key}>{segment.value}</Text>;
            }
            if (segment.type === 'hashtag') {
              return (
                <Text
                  key={segment.key}
                  style={styles.link}
                  onPress={(event) => {
                    event.stopPropagation?.();
                    if (!lockLinks) go(hashtagRoute(segment.value));
                  }}
                  suppressHighlighting>
                  {`#${segment.value}`}
                </Text>
              );
            }
            return (
              <Text
                key={segment.key}
                style={styles.link}
                onPress={(event) => {
                  event.stopPropagation?.();
                  openMention(segment.value);
                }}
                suppressHighlighting>
                {`@${segment.value}`}
              </Text>
            );
          })}
          {!expanded && caption.length > 100 ? <Text style={styles.link}> …more</Text> : null}
        </Text>
        </ScrollView>
      ) : null}

      {/* 3. Comment preview: hidden when comments are off or the reel has no comments. */}
      {reel.allowComments !== false && totalComments > 0 ? (
        <Pressable
          onPress={onComments}
          style={styles.commentPreview}
          accessibilityRole="button"
          accessibilityLabel={
            previewUsername
              ? `Open comments. ${previewUsername}${otherComments > 0 ? ` and ${otherComments} others commented` : ' commented'}`
              : `Open ${totalComments} comments`
          }>
          {previewUsername ? (
            <EsogramAvatar imageUrl={previewAvatar} username={previewUsername} size={20} />
          ) : (
            <Ionicons name="chatbubble-ellipses" size={16} color="#FFFFFF" />
          )}
          <Text style={styles.commentText} numberOfLines={1}>
            {previewUsername ? (
              <>
                <Text style={styles.commentUser}>{previewUsername}</Text>
                {otherComments > 0
                  ? ` and ${formatCount(otherComments)} ${otherComments === 1 ? 'other' : 'others'} commented`
                  : ' commented'}
              </>
            ) : (
              `${formatCount(totalComments)} ${totalComments === 1 ? 'comment' : 'comments'}`
            )}
          </Text>
        </Pressable>
      ) : null}

      {/* 4. Bottom pills: music only when present, people only when tagged. */}
      {reel.hasEditorTemplate && reel.audio?.id ? <UseEditorTemplate postId={reel.id} audioId={reel.audio.id} color="#FFFFFF" /> : null}
      {audioText || taggedPeople.length > 0 || reel.location ? (
        <View style={styles.pillsRow}>
          {reel.audio?.id && audioText ? (
            <Pressable
              onPress={onAudio}
              style={styles.pill}
              touchSize={30}
              accessibilityRole="button"
              accessibilityLabel={`Open audio ${audioText}`}>
              <Ionicons name="musical-note" size={13} color="#FFFFFF" />
              <Text style={styles.pillText} numberOfLines={1}>
                {audioText}
              </Text>
            </Pressable>
          ) : null}

          {taggedPeople.length > 0 ? (
            <Pressable
              onPress={onPeople}
              style={styles.pill}
              touchSize={30}
              accessibilityRole="button"
              accessibilityLabel={`Open tagged people, ${taggedPeople.length}`}>
              <Ionicons name="person" size={13} color="#FFFFFF" />
              <Text style={styles.pillText} numberOfLines={1}>
                {taggedPeople.length} {taggedPeople.length === 1 ? 'person' : 'people'}
              </Text>
            </Pressable>
          ) : null}

          {reel.location ? (
            <Pressable
              onPress={onLocation}
              style={styles.pill}
              touchSize={30}
              accessibilityRole="button"
              accessibilityLabel={`Open ${reel.location}`}>
              <Ionicons name="location-sharp" size={12} color="#FFFFFF" />
              <Text style={[styles.pillText, styles.locationText]} numberOfLines={1}>
                {reel.location}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
    </>
  );
}

const textShadow = {
  textShadowColor: 'rgba(0,0,0,0.65)',
  textShadowOffset: { width: 0, height: 1 },
  textShadowRadius: 2,
};

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 12,
    gap: 6,
    zIndex: 3,
  },
  giftPill: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 5,
    minHeight: 28, paddingHorizontal: 10, borderRadius: 16, backgroundColor: '#FFFFFF' },
  giftLabel: { color: '#151515', fontSize: 12, fontFamily: fonts2026.sansSemiBold },
  ownerRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 38 },
  ownerNameLine: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1, minWidth: 0 },
  ownerNamePress: { flexShrink: 1, minWidth: 0 },
  username: {
    color: '#FFFFFF',
    fontFamily: fonts2026.sansBold,
    fontSize: 15,
    flexShrink: 1,
    minWidth: 0,
    ...textShadow,
  },
  followPill: {
    borderWidth: 1,
    borderColor: '#FFFFFF',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 5,
    minHeight: 32,
    justifyContent: 'center',
  },
  followPillMuted: {
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderColor: 'rgba(255,255,255,0.34)',
  },
  followText: { color: '#FFFFFF', fontFamily: fonts2026.sansBold, fontSize: 13 },
  privacyPill: { backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  privacyPillText: { color: '#FFFFFF', fontSize: 10, fontFamily: fonts2026.sansSemiBold, ...textShadow },
  followPillOffline: { backgroundColor: 'rgba(120,120,120,0.75)', borderColor: 'rgba(120,120,120,0.75)' },
  caption: {
    color: '#FFFFFF',
    fontSize: 14,
    lineHeight: 19,
    paddingLeft: 2,
    ...textShadow,
  },
  link: { color: '#FFFFFF', fontFamily: fonts2026.sansBold, textDecorationLine: 'underline' },
  commentPreview: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingLeft: 2,
    maxWidth: '100%',
    minHeight: 24,
  },
  commentText: { color: '#E7E7E7', fontSize: 12.5, flexShrink: 1, ...textShadow },
  commentUser: { color: '#FFFFFF', fontFamily: fonts2026.sansBold },
  pillsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 30,
    gap: 6,
    paddingLeft: 2,
    maxWidth: '100%',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(0,0,0,0.5)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.16)',
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 5,
    maxWidth: 220,
    minWidth: 0,
    flexShrink: 1,
  },
  pillText: { color: '#FFFFFF', fontSize: 12, flexShrink: 1, ...textShadow },
  locationText: { maxWidth: 140 },
});
