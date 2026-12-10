/**
 * The caption block at the bottom left.
 *
 * Username in 14 px bold, Follow next to it, the caption on two lines with
 * "more", then the music row. It sits on the left because the eye reads left to
 * right and the thumb owns the right edge. Every word here is a link: username
 * and @mentions open a profile, #tags open the tag page, the music note opens
 * the audio page and the effect chip opens the effect page.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { CaptionText } from '@/components/profile/CaptionText';
import { effectById, type Reel } from '@/lib/reels';
import { useProfileStore } from '@/store/profileStore';
import { VerifiedBadge } from '@/components/verified/VerifiedBadge';

type Props = {
  reel: Reel;
  following: boolean;
  /** Bottom of the block, above the progress line and tab bar. */
  bottom: number;
  onFollow: () => void;
  onOpenProfile: () => void;
  onAudio: () => void;
  onEffect: () => void;
  onLocation: () => void;
};

export function ReelInfo({
  reel,
  following,
  bottom,
  onFollow,
  onOpenProfile,
  onAudio,
  onEffect,
  onLocation,
}: Props) {
  const { width } = useWindowDimensions();
  const users = useProfileStore((state) => state.users);
  const [expanded, setExpanded] = useState(false);
  const effect = effectById(reel.effects[0]);
  const longCaption = reel.caption.length > 64;

  return (
    <View style={[styles.wrap, { bottom, maxWidth: width - 96 }]}>
      <View style={styles.nameRow}>
        <Pressable
          onPress={onOpenProfile}
          accessibilityRole="button"
          accessibilityLabel={`Open ${reel.username}`}>
          <Text style={styles.username}>{reel.username}</Text>
        </Pressable>
        <VerifiedBadge
          username={reel.username}
          isVerified={Boolean(users[reel.username]?.isVerified)}
          showUsername={false}
          size={14}
        />
        <View style={styles.dot} />
        <Pressable
          onPress={onFollow}
          accessibilityRole="button"
          accessibilityLabel={following ? `Unfollow ${reel.username}` : `Follow ${reel.username}`}
          hitSlop={8}>
          <Text style={[styles.follow, following ? styles.following : null]}>
            {following ? 'Following' : 'Follow'}
          </Text>
        </Pressable>
      </View>

      {reel.caption ? (
        expanded ? (
          <CaptionText
            caption={reel.caption}
            style={styles.caption}
            tapColor="#FFFFFF"
          />
        ) : (
          <Pressable
            onPress={() => longCaption && setExpanded(true)}
            accessibilityRole={longCaption ? 'button' : undefined}
            accessibilityLabel={longCaption ? 'Read the full caption' : undefined}>
            <Text style={styles.caption} numberOfLines={2}>
              {reel.caption}
              {longCaption ? <Text style={styles.more}> more</Text> : null}
            </Text>
          </Pressable>
        )
      ) : null}

      <View style={styles.metaRow}>
        <Pressable
          onPress={onAudio}
          style={styles.audio}
          accessibilityRole="button"
          accessibilityLabel={`Open audio ${reel.audio.name}`}>
          <Ionicons name="musical-note" size={13} color="#FFFFFF" />
          <Marquee text={`${reel.audio.name} · ${reel.audio.artist}`} />
        </Pressable>
      </View>

      <View style={styles.chips}>
        {effect ? (
          <Pressable
            onPress={onEffect}
            style={styles.chip}
            accessibilityRole="button"
            accessibilityLabel={`Open the ${effect.name} effect`}>
            <Ionicons name="sparkles" size={11} color="#FFFFFF" />
            <Text style={styles.chipText}>{effect.name}</Text>
          </Pressable>
        ) : null}
        {reel.location ? (
          <Pressable
            onPress={onLocation}
            style={styles.chip}
            accessibilityRole="button"
            accessibilityLabel={`Open ${reel.location}`}>
            <Ionicons name="location-sharp" size={11} color="#FFFFFF" />
            <Text style={styles.chipText}>{reel.location}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/** Long audio names scroll once instead of being cut off. */
function Marquee({ text }: { text: string }) {
  const [containerWidth, setContainerWidth] = useState(0);
  const [textWidth, setTextWidth] = useState(0);
  const shift = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (textWidth <= containerWidth || containerWidth === 0) {
      shift.setValue(0);
      return;
    }
    const distance = textWidth - containerWidth + 24;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(1200),
        Animated.timing(shift, {
          toValue: -distance,
          duration: Math.max(2400, distance * 45),
          useNativeDriver: true,
        }),
        Animated.delay(600),
        Animated.timing(shift, { toValue: 0, duration: 300, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [containerWidth, textWidth, shift]);

  return (
    <View
      style={styles.marquee}
      onLayout={(event) => setContainerWidth(event.nativeEvent.layout.width)}>
      <Animated.Text
        style={[styles.audioText, { transform: [{ translateX: shift }] }]}
        numberOfLines={1}
        onLayout={(event) => setTextWidth(event.nativeEvent.layout.width)}>
        {text}
      </Animated.Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 16,
    gap: 8,
    zIndex: 3,
  },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  username: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  dot: { width: 3, height: 3, borderRadius: 2, backgroundColor: '#D3D3D3' },
  follow: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  following: { color: '#D3D3D3', fontWeight: '600' },
  caption: { color: '#FFFFFF', fontSize: 14, lineHeight: 19 },
  more: { color: '#D3D3D3', fontWeight: '600' },
  metaRow: { flexDirection: 'row', alignItems: 'center' },
  audio: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1 },
  marquee: { overflow: 'hidden', maxWidth: 220 },
  audioText: { color: '#FFFFFF', fontSize: 14 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderRadius: 11,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  chipText: { color: '#FFFFFF', fontSize: 11, fontWeight: '600', maxWidth: 170 },
});
