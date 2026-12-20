/**
 * Audio page — /reels/audio/:audioId
 *
 * Deep link: esogram://reels/audio/789
 *            https://esogram.app/reels/audio/789
 *            esogram://audio/789 (the older path re-exports this screen)
 *
 * Shows the sound, who made it, how many reels use it, and every one of those
 * reels as a grid. [Use audio] opens the reel camera with this sound attached,
 * so the page is a route into creating, not a dead end.
 */
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useIsFocused } from '@react-navigation/native';
import { getTrackStreamUrl } from '@/lib/audioPlayback';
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
import { fetchPostAudio, formatCount, reelsUsingAudio } from '@/lib/reels';
import { ReelGrid } from '@/components/reels/ReelGrid';
import { REEL_COLORS, ReelPage, ReelPageHeader } from '@/components/reels/ReelPage';
import { useCreateStore } from '@/store/createStore';
import { isApiConfigured } from '@/lib/config';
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

  const [loaded, setLoaded] = useState<{ id: string; data: Awaited<ReturnType<typeof fetchPostAudio>> }>();
  const [failed, setFailed] = useState<string>();
  useEffect(() => {
    if (!audioId || !isApiConfigured) return;
    let active = true;
    setFailed(undefined);
    void fetchPostAudio(audioId).then(
      (data) => { if (active) setLoaded({ id: audioId, data }); },
      () => { if (active) setFailed(audioId); },
    );
    return () => { active = false; };
  }, [audioId]);
  const audio = loaded?.id === audioId ? loaded.data : undefined;
  const focused = useIsFocused();
  const player = useAudioPlayer(audio?.reusable ? getTrackStreamUrl(audioId) : null);
  const playback = useAudioPlayerStatus(player);
  useEffect(() => {
    if (!focused) player.pause();
  }, [focused, player]);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (status === 'idle') void load();
  }, [status, load]);

  const matches = useMemo(() => audio?.reels ?? (isApiConfigured ? [] : reelsUsingAudio(reels, audioId)), [audio, reels, audioId]);
  const first = matches[0];
  const creator = first ? users[first.audio.artist] ?? users[first.username] : undefined;
  const name = audio?.name || first?.audio.name || 'Audio';
  const artist = audio?.artist || first?.audio.artist || '';
  const count = audio?.count ?? matches.length;
  const plays = matches.reduce((total, reel) => total + reel.views, 0);

  return (
    <ReelPage>
      <ReelPageHeader
        title={name}
        subtitle={audio || count ? `${count} ${count === 1 ? 'reel' : 'reels'}` : undefined}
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
              onPress={() => { if (artist && (audio?.is_original || first?.audio.isOriginal)) go(`/profile/${encodeURIComponent(artist)}`); }}
              accessibilityRole="button"
              accessibilityLabel={`Open ${first?.audio.artist ?? 'the creator'}`}>
              <Text style={styles.artist} numberOfLines={1}>
                {audio?.is_original || first?.audio.isOriginal ? 'Original audio' : 'Audio'} · {artist || 'Unknown'}
              </Text>
            </Pressable>
            <Text style={styles.meta}>
              {formatCount(plays)} plays · {count} {count === 1 ? 'reel' : 'reels'}
            </Text>
          </View>
        </View>

        <View style={styles.actions}>
          {audio?.reusable && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={playback.playing ? 'Pause audio' : 'Play audio'}
              style={styles.iconButton}
              onPress={async () => {
                if (player.playing) return player.pause();
                if (player.duration > 0 && player.currentTime >= player.duration) await player.seekTo(0);
                player.play();
              }}>
              <Ionicons name={playback.playing ? 'pause' : 'play'} size={22} color={REEL_COLORS.text} />
            </Pressable>
          )}
          <Pressable
            disabled={!audio?.reusable}
            onPress={() => {
              useCreateStore.getState().setMusic({ id: audioId, title: name, artist });
              go(`/create/reel?audioId=${encodeURIComponent(audioId)}&audioName=${encodeURIComponent(name)}`);
            }}
            style={[styles.useButton, !audio?.reusable && { opacity: 0.5 }]}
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
          emptyText={failed === audioId ? "This audio is unavailable." : !audio && isApiConfigured ? "Loading audio…" : "No reels use this audio yet."}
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
