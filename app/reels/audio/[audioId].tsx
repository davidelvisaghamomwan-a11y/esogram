/**
 * Audio page — /reels/audio/:audioId
 *
 * Deep link: instaclone://reels/audio/789
 *            https://instaclone.app/reels/audio/789
 *            instaclone://audio/789 (the older path re-exports this screen)
 *
 * Shows the sound, who made it, how many reels use it, and every one of those
 * reels as a grid. [Use audio] opens the reel camera with this sound attached,
 * so the page is a route into creating, not a dead end.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useReelsStore } from '@/store/reelsStore';
import { useProfileStore } from '@/store/profileStore';
import { formatCount, reelsUsingAudio } from '@/lib/reels';
import { ReelGrid } from '@/components/reels/ReelGrid';
import { REEL_COLORS, ReelPage, ReelPageHeader } from '@/components/reels/ReelPage';
import { generateAudioLink } from '@/utils/deepLink';
import { go } from '@/utils/navigation';

export default function ReelAudioScreen() {
  const { audioId: raw } = useLocalSearchParams<{ audioId?: string }>();
  const audioId = typeof raw === 'string' ? raw : '';
  const reels = useReelsStore((state) => state.reels);
  const status = useReelsStore((state) => state.status);
  const load = useReelsStore((state) => state.load);
  const showToast = useReelsStore((state) => state.showToast);
  const users = useProfileStore((state) => state.users);

  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (status === 'idle') void load();
  }, [status, load]);

  const matches = useMemo(() => reelsUsingAudio(reels, audioId), [reels, audioId]);
  const first = matches[0];
  const creator = first ? users[first.audio.artist] ?? users[first.username] : undefined;
  const name = first?.audio.name ?? 'Audio';
  const plays = matches.reduce((total, reel) => total + reel.views, 0);

  return (
    <ReelPage>
      <ReelPageHeader
        title={name}
        subtitle={matches.length ? `${matches.length} ${matches.length === 1 ? 'reel' : 'reels'}` : undefined}
        fallback="/reels"
      />

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <View style={styles.disc}>
            {creator ? (
              <Image source={{ uri: creator.avatar }} style={styles.discImage} />
            ) : (
              <Ionicons name="musical-notes" size={30} color={REEL_COLORS.text} />
            )}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.name} numberOfLines={2}>
              {name}
            </Text>
            <Pressable
              onPress={() => (first ? go(`/profile/${first.audio.artist}`) : undefined)}
              accessibilityRole="button"
              accessibilityLabel={`Open ${first?.audio.artist ?? 'the creator'}`}>
              <Text style={styles.artist} numberOfLines={1}>
                {first?.audio.isOriginal ? 'Original audio' : 'Audio'} · {first?.audio.artist ?? 'Unknown'}
              </Text>
            </Pressable>
            <Text style={styles.meta}>
              {formatCount(plays)} plays · {matches.length} {matches.length === 1 ? 'reel' : 'reels'}
            </Text>
          </View>
        </View>

        <View style={styles.actions}>
          <Pressable
            onPress={() => go(`/create/reel?audioId=${encodeURIComponent(audioId)}`)}
            style={styles.useButton}
            accessibilityRole="button"
            accessibilityLabel="Use audio">
            <Ionicons name="camera" size={18} color="#FFFFFF" />
            <Text style={styles.useText}>Use audio</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              setSaved((value) => !value);
              showToast(saved ? 'Audio removed from saved' : 'Audio saved');
            }}
            style={styles.iconButton}
            accessibilityRole="button"
            accessibilityLabel={saved ? 'Remove audio from saved' : 'Save audio'}>
            <Ionicons
              name={saved ? 'bookmark' : 'bookmark-outline'}
              size={22}
              color={REEL_COLORS.text}
            />
          </Pressable>
          <Pressable
            onPress={async () => {
              await Clipboard.setStringAsync(generateAudioLink(audioId));
              showToast('Audio link copied');
            }}
            style={styles.iconButton}
            accessibilityRole="button"
            accessibilityLabel="Copy audio link">
            <Ionicons name="share-outline" size={22} color={REEL_COLORS.text} />
          </Pressable>
        </View>

        <Text style={styles.section}>Reels using this audio</Text>
        <ReelGrid
          reels={matches}
          onPressReel={(reel) => go(`/reel/${reel.id}`)}
          emptyText="No reels use this audio yet. Be the first."
        />
      </ScrollView>
    </ReelPage>
  );
}

const styles = StyleSheet.create({
  body: { paddingBottom: 40 },
  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 16,
  },
  disc: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: REEL_COLORS.surface,
    borderWidth: 2,
    borderColor: REEL_COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  discImage: { width: 72, height: 72, borderRadius: 36 },
  name: { color: REEL_COLORS.text, fontSize: 17, fontWeight: '700' },
  artist: { color: REEL_COLORS.muted, fontSize: 13, marginTop: 3 },
  meta: { color: REEL_COLORS.muted, fontSize: 11, marginTop: 4 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16 },
  useButton: {
    flex: 1,
    minHeight: 46,
    borderRadius: 8,
    backgroundColor: REEL_COLORS.accent,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  useText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  iconButton: {
    width: 46,
    height: 46,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: REEL_COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  section: {
    color: REEL_COLORS.text,
    fontSize: 14,
    fontWeight: '700',
    paddingHorizontal: 16,
    marginTop: 22,
    marginBottom: 10,
  },
});
