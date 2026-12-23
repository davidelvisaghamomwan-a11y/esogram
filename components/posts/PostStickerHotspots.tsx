import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type { StickerHotspot } from '@/lib/feed';
import { fetchPostPoll, votePostPoll } from '@/lib/postStickerApi';

function slugify(value: string) {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'place';
}

function openSticker(spot: StickerHotspot) {
  if (spot.kind === 'Location') {
    const id = spot.meta?.locationId || slugify(spot.meta?.place ?? spot.label);
    router.push(`/explore/location/${encodeURIComponent(id)}` as never);
    return;
  }
  if (spot.kind === 'Mention') {
    const username = (spot.meta?.username ?? spot.label).replace(/^@/, '').trim();
    if (username) router.push(`/profile/${encodeURIComponent(username)}` as never);
    return;
  }
  if (spot.kind === 'Hashtag') {
    const tag = (spot.meta?.tag ?? spot.label).replace(/^#/, '').trim();
    if (tag) router.push(`/explore/hashtag/${encodeURIComponent(tag)}` as never);
  }
}

function PollStickerCard({ postId, spot, width }: { postId: string; spot: StickerHotspot; width: number }) {
  const options = spot.meta?.options ?? ['', ''];
  const unit = Math.max(0.55, width / 360);
  const size = unit * spot.scale;
  const cardWidth = Math.min(width * 0.82, 240 * size);
  const [votes, setVotes] = useState<[number, number]>([0, 0]);
  const [myVote, setMyVote] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    void fetchPostPoll(postId, spot.id).then((result) => {
      if (!alive || !result) return;
      const tally: [number, number] = [0, 0];
      result.votes.forEach((row) => {
        if (row.option === 0 || row.option === 1) tally[row.option] = row.total;
      });
      setVotes(tally);
      setMyVote(result.my_option === 0 || result.my_option === 1 ? result.my_option : null);
    });
    return () => { alive = false; };
  }, [postId, spot.id]);

  const vote = async (option: 0 | 1) => {
    if (busy) return;
    setBusy(true);
    const previousVotes: [number, number] = [votes[0], votes[1]];
    const previousVote = myVote;
    const next: [number, number] = [votes[0], votes[1]];
    if (previousVote !== null) next[previousVote] = Math.max(0, next[previousVote] - 1);
    next[option] += 1;
    setVotes(next);
    setMyVote(option);
    const result = await votePostPoll(postId, spot.id, option);
    if (result) {
      const tally: [number, number] = [0, 0];
      result.votes.forEach((row) => {
        if (row.option === 0 || row.option === 1) tally[row.option] = row.total;
      });
      setVotes(tally);
      setMyVote(result.my_option === 0 || result.my_option === 1 ? result.my_option : option);
    }
    // When the device is offline the optimistic vote stays visible.
    setBusy(false);
  };

  const total = votes[0] + votes[1];
  return (
    <View
      style={[
        styles.pollCard,
        {
          width: cardWidth,
          left: `${spot.x * 100}%`,
          top: `${spot.y * 100}%`,
          paddingHorizontal: 12 * size,
          paddingVertical: 10 * size,
          gap: 7 * size,
          transform: [{ translateX: '-50%' }, { translateY: '-50%' }, { rotate: `${spot.rotation}rad` }],
        },
      ]}>
      <Text style={[styles.pollQuestion, { fontSize: 15 * size }]} numberOfLines={2}>
        {spot.meta?.question || spot.label || 'Poll'}
      </Text>
      {options.map((option, index) => {
        const count = votes[index];
        const percent = total ? Math.round((count / total) * 100) : 0;
        const selected = myVote === index;
        return (
          <Pressable
            key={`${option}-${index}`}
            accessibilityRole="button"
            accessibilityLabel={`Vote ${option}`}
            accessibilityState={{ selected }}
            disabled={busy}
            onPress={() => void vote(index as 0 | 1)}
            style={[
              styles.pollOption,
              { minHeight: 34 * size, borderRadius: 9 * size, paddingHorizontal: 10 * size },
              index === 0 ? styles.pollOptionFirst : styles.pollOptionSecond,
              selected && styles.pollOptionSelected,
            ]}>
            {myVote !== null ? (
              <View
                pointerEvents="none"
                style={[styles.pollFill, { width: `${percent}%`, backgroundColor: index === 0 ? 'rgba(255,40,86,0.55)' : 'rgba(255,255,255,0.22)' }]}
              />
            ) : null}
            <Text style={[styles.pollOptionText, { fontSize: 14 * size }]} numberOfLines={1}>
              {option}{myVote !== null ? ` · ${percent}%` : ''}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * Tappable area over the stickers baked into the posted video.
 * Location, Mention and Hashtag open their pages; Poll renders voting buttons.
 */
export function PostStickerHotspots({ postId, stickers, width, height }: {
  postId: string;
  stickers?: StickerHotspot[];
  width?: number;
  height?: number;
}) {
  const window = useWindowDimensions();
  const frameWidth = width ?? window.width;
  const frameHeight = height ?? window.height;
  if (!stickers?.length) return null;
  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      {stickers.map((spot) => {
        if (spot.kind === 'Poll') {
          return <PollStickerCard key={`poll-${spot.id}`} postId={postId} spot={spot} width={frameWidth} />;
        }
        return (
          <Pressable
            key={`${spot.kind}-${spot.id}`}
            accessibilityRole="button"
            accessibilityLabel={
              spot.kind === 'Location' ? `Open location ${spot.label}`
                : spot.kind === 'Mention' ? `Open ${spot.label} profile`
                  : `Open hashtag ${spot.label}`
            }
            onPress={() => openSticker(spot)}
            style={[
              styles.hotspot,
              {
                width: Math.min(240, frameWidth * 0.7),
                height: 52,
                left: spot.x * frameWidth,
                top: spot.y * frameHeight,
                transform: [{ translateX: '-50%' }, { translateY: '-50%' }],
              },
            ]}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  hotspot: { position: 'absolute', backgroundColor: 'transparent' },
  pollCard: {
    position: 'absolute',
    borderRadius: 14,
    backgroundColor: 'rgba(17,24,39,0.92)',
  },
  pollQuestion: { color: '#FFFFFF', fontWeight: '800', textAlign: 'center' },
  pollOption: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pollOptionFirst: { backgroundColor: '#FF2856' },
  pollOptionSecond: { backgroundColor: 'rgba(255,255,255,0.16)' },
  pollOptionSelected: { borderWidth: 1.5, borderColor: '#FFFFFF' },
  pollFill: { position: 'absolute', left: 0, top: 0, bottom: 0 },
  pollOptionText: { color: '#FFFFFF', fontWeight: '700' },
});
