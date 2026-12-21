import { Ionicons } from '@expo/vector-icons';
import { fonts2026 } from '@/src/theme/fonts2026';
import { useIsFocused } from '@react-navigation/native';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FilterOverlay } from '@/components/filters/FilteredLayer';
import { StoryMedia } from '@/components/story/StoryMedia';
import { StorySoundtrack } from '@/components/story/StoryMusic';
import { StoryProgress } from '@/components/story/StoryProgress';
import { StoryStickerView } from '@/components/story/StoryStickerView';
import { findBuiltIn } from '@/config/filters';
import { useHighlightData } from '@/hooks/useHighlightData';
import { filterStyle, scaleParams } from '@/lib/filters';
import { fetchHighlight, fetchStoryArchive, listHighlights } from '@/lib/highlightApi';
import { STORY } from '@/lib/storyTheme';
import { useProfileStore } from '@/store/profileStore';
import { storyFromRow, useStoryStore } from '@/store/storyStore';
import { reshareArchivedStory, type StoryFeedRow } from '@/lib/storyApi';
import { useNotificationStore } from '@/store/notificationStore';
import { generateHighlightLink } from '@/utils/deepLink';
import { go, goBack, goReplace } from '@/utils/navigation';

export default function HighlightViewerScreen() {
  const { username, highlightId, storyId } = useLocalSearchParams<{ username: string; highlightId: string; storyId?: string }>();
  const me = useProfileStore((state) => state.me);
  const archive = highlightId === 'archive';
  const load = useCallback(async () => {
    if (archive) return { title: 'Story archive', stories: await fetchStoryArchive(), nextHighlightId: null as string | null };
    const [detail, summaries] = await Promise.all([
      fetchHighlight(username, highlightId),
      listHighlights(username).catch(() => []),
    ]);
    const position = summaries.findIndex((item) => item.id === highlightId);
    const nextHighlightId = position >= 0 ? summaries[position + 1]?.id ?? null : null;
    return { ...detail, nextHighlightId };
  }, [archive, username, highlightId]);
  const enabled = username && highlightId && (!archive || Boolean(me && me === username));
  const { data, loading, error, reload } = useHighlightData(enabled ? `${username}/${highlightId}` : null, load);
  const close = useCallback(() => goBack(`/profile/${username}`), [username]);
  if (data?.stories.length) {
    return <Playback key={`${username}/${highlightId}/${storyId ?? ''}`} stories={data.stories} title={data.title}
      username={username} highlightId={highlightId} storyId={storyId} archive={archive} owner={me === username}
      nextHighlightId={data.nextHighlightId ?? null} close={close} />;
  }
  return (
    <SafeAreaView style={[styles.screen, styles.center]}>
      {loading ? <ActivityIndicator color={STORY.text} /> :
        <Text style={styles.label}>{error ? 'Could not open this highlight.' : 'No stories are available here.'}</Text>}
      {error && <Pressable onPress={reload} style={styles.button} accessibilityRole="button"><Text style={styles.label}>Retry</Text></Pressable>}
      <Pressable onPress={close} style={styles.button} accessibilityRole="button"><Text style={styles.label}>Back to profile</Text></Pressable>
      {!loading && !archive && enabled && username === me && data && (
        <Pressable onPress={() => go(`/profile/${username}/highlight/edit/${highlightId}`)} style={styles.button} accessibilityRole="button">
          <Text style={styles.label}>Edit highlight</Text>
        </Pressable>
      )}
    </SafeAreaView>
  );
}

function Playback({ stories, title, username, highlightId, storyId, archive, owner, nextHighlightId, close }: {
  stories: StoryFeedRow[]; title: string; username: string; highlightId: string; storyId?: string;
  archive: boolean; owner: boolean; nextHighlightId: string | null; close: () => void;
}) {
  const [index, setIndex] = useState(() => Math.max(0, stories.findIndex((row) => row.id === storyId)));
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(true);
  const [frame, setFrame] = useState({ width: 0, height: 0 });
  const [sharing, setSharing] = useState(false);
  const focused = useIsFocused();
  const touchX = useRef<number | null>(null);
  const story = storyFromRow(stories[index]);
  const isPhoto = story.kind === 'photo';
  // A photo with music stays for its selected clip, up to 15 s (full song if shorter).
  const photoMusicMs = isPhoto && story.music
    ? Math.min(15_000, Math.max(1_000, (Number(story.music.duration) || 15) * 1000))
    : 0;
  const duration = photoMusicMs || story.durationMs || 5000;
  const next = useCallback(() => {
    if (index === stories.length - 1) {
      // Move to the next highlight in the profile row after this one finishes.
      if (nextHighlightId && !archive) goReplace(`/profile/${username}/highlight/${nextHighlightId}`);
      else close();
    } else { setIndex(index + 1); setProgress(0); }
  }, [archive, close, index, nextHighlightId, stories.length, username]);
  useEffect(() => {
    if (paused || !focused || sharing) return;
    let last = Date.now();
    const timer = setInterval(() => {
      const time = Date.now();
      const elapsed = time - last;
      last = time;
      setProgress((current) => Math.min(1, current + elapsed / duration));
    }, 50);
    return () => clearInterval(timer);
  }, [duration, index, paused, focused, sharing]);
  useEffect(() => { if (progress >= 1) next(); }, [next, progress]);
  const filter = findBuiltIn(typeof story.filter === 'string' ? story.filter : null);
  const params = filter ? scaleParams(filter.params, story.filterIntensity ?? 1) : null;
  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.canvas} onLayout={({ nativeEvent }) => setFrame(nativeEvent.layout)}>
        <View style={[StyleSheet.absoluteFill, params && filterStyle(params)]}>
          {story.music ? (
            <StorySoundtrack key={story.id} trackId={story.music.id}
              volume={story.musicMuted ? 0 : story.musicVolume ?? 1} startTime={story.music.startTime}
              loop={!isPhoto} duration={isPhoto ? duration / 1000 : undefined}
              playing={focused && !paused && !sharing && !muted} />
          ) : null}
          <StoryMedia key={story.id} story={story} paused={paused || !focused || sharing} muted={muted} volume={story.videoVolume ?? 1} />
        </View>
        {params && <FilterOverlay params={params} />}
        <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {story.kind === 'text' && story.text ? <View style={[StyleSheet.absoluteFill, styles.center]}><Text style={styles.label}>{story.text}</Text></View> : null}
          {story.drawings?.map((stroke) => stroke.points.map((point, i) => (
            <View key={`${stroke.id}-${i}`} style={{ position: 'absolute', width: stroke.width, height: stroke.width,
              left: point.x * frame.width - stroke.width / 2, top: point.y * frame.height - stroke.width / 2,
              borderRadius: stroke.width / 2, backgroundColor: stroke.color }} />
          )))}
          {story.texts?.map((layer) => <Text key={layer.id}
            style={{ position: 'absolute', left: `${layer.x * 100}%`, top: `${layer.y * 100}%`,
              color: layer.color, fontSize: layer.size, fontWeight: '700',
              fontFamily: layer.font === 'pen' ? fonts2026.penBold : layer.font === 'mono' ? fonts2026.mono : layer.font === 'serif' ? 'Georgia' : undefined,
              backgroundColor: layer.background ? STORY.scrim : 'transparent' }}>{layer.text}</Text>)}
          {story.stickers.map((sticker) => <StoryStickerView key={sticker.id} storyId={story.id} sticker={sticker} />)}
        </View>
        <View style={[StyleSheet.absoluteFill, styles.row]} onTouchStart={(event) => { touchX.current = event.nativeEvent.pageX; }}
          onTouchEnd={(event) => {
            if (touchX.current == null) return;
            const delta = event.nativeEvent.pageX - touchX.current;
            touchX.current = null;
            if (delta < -60) next();
            else if (delta > 60 && index > 0) { setIndex(index - 1); setProgress(0); }
          }}>
          <Pressable style={{ flex: 1 }} onPress={() => { if (index) { setIndex(index - 1); setProgress(0); } }}
            onLongPress={() => setPaused(true)} onPressOut={() => setPaused(false)} accessibilityRole="button" accessibilityLabel="Previous story" />
          <Pressable style={{ flex: 2 }} onPress={next} onLongPress={() => setPaused(true)} onPressOut={() => setPaused(false)}
            accessibilityRole="button" accessibilityLabel="Next story" />
        </View>
        <View style={styles.header}>
          <StoryProgress count={stories.length} index={index} progress={progress} />
          <View style={styles.row}>
            <Text style={[styles.label, { flex: 1 }]} numberOfLines={1}>{title} · @{username}</Text>
            {(story.video || story.music) && <Pressable style={styles.button} onPress={() => setMuted(!muted)} accessibilityRole="button"
              accessibilityLabel={muted ? 'Turn sound on' : 'Mute sound'}>
              <Ionicons name={muted ? 'volume-mute' : 'volume-high'} size={22} color={STORY.text} />
            </Pressable>}
            <Pressable style={styles.button} onPress={close} accessibilityRole="button" accessibilityLabel="Close">
              <Ionicons name="close" size={25} color={STORY.text} />
            </Pressable>
          </View>
        </View>
        <View style={styles.actions}>
          <Pressable style={styles.button} onPress={() => setPaused(!paused)} accessibilityRole="button">
            <Text style={styles.label}>{paused ? 'Resume' : 'Pause'}</Text>
          </Pressable>
          {!archive && <Pressable style={styles.button} onPress={() => {
            setPaused(true);
            void Share.share({ message: generateHighlightLink(username, highlightId) }).catch(() => {});
          }} accessibilityRole="button"><Text style={styles.label}>Share</Text></Pressable>}
          {owner && archive && <Pressable style={styles.button} disabled={sharing} onPress={() => {
            setSharing(true);
            void reshareArchivedStory(story.id).then(() => {
              void useStoryStore.getState().syncFromServer();
              useNotificationStore.getState().flash('Re-shared');
              goReplace('/home');
            }).catch(() => { useNotificationStore.getState().flash('Could not re-share story. Try again.'); setSharing(false); });
          }} accessibilityRole="button"><Text style={styles.label}>{sharing ? 'Sharing…' : 'Re-share to Story'}</Text></Pressable>}
          {owner && <Pressable style={styles.button} onPress={() => go(archive
            ? `/profile/${username}/highlight/create?storyId=${encodeURIComponent(story.id)}`
            : `/profile/${username}/highlight/edit/${highlightId}`)} accessibilityRole="button">
            <Text style={styles.label}>{archive ? 'Add to highlight' : 'Edit highlight'}</Text>
          </Pressable>}
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: STORY.background },
  canvas: { flex: 1, width: '100%', maxWidth: 600, alignSelf: 'center', overflow: 'hidden' },
  center: { justifyContent: 'center', alignItems: 'center', padding: 16 },
  row: { flexDirection: 'row', alignItems: 'stretch' },
  header: { paddingHorizontal: 12, backgroundColor: STORY.scrim },
  button: { minWidth: 48, minHeight: 48, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center' },
  label: { color: STORY.text, fontSize: 16, fontWeight: '600', alignSelf: 'center' },
  actions: { position: 'absolute', bottom: 0, right: 0, left: 0, flexDirection: 'row',
    justifyContent: 'center', backgroundColor: STORY.scrim },
});
