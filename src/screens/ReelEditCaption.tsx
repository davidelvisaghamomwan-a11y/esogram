/**
 * Reel Re-Caption / Edit Caption — /reel/edit-caption?reelId=
 *
 * Comes from Reels Page or Profile > Reels tab > your reel > ... > Edit.
 * Reuses the former Caption rows and the former Tag People / Add Location
 * pages. Only caption, tagged people and location can change. Video, music,
 * cover, audience and advanced settings stay locked after Share.
 */
import { CAPTION_LIMIT, captionIssue, limitTextEdit } from '@/lib/textLimits';
import { Ionicons } from '@expo/vector-icons';
import { ResizeMode, Video } from 'expo-av';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { updatePostCaption } from '@/lib/api';
import { useKeyboardPadding } from '@/lib/hooks/useKeyboardPadding';
import { useLayout } from '@/lib/layout';
import { useCreateStore } from '@/store/createStore';
import { useExploreStore } from '@/store/exploreStore';
import { useFeedStore } from '@/store/feedStore';
import { useProfileStore } from '@/store/profileStore';
import { useReelsStore } from '@/store/reelsStore';
import type { ReelTagPin } from '@/lib/reels';
import { fonts2026 } from '../theme/fonts2026';

const WHITE = '#FFFFFF';
const TEXT = '#111111';
const MUTED = '#8E8E8E';
const LINE = '#E5E5E5';
const BLUE = '#0095F6';
const BOX_BG = '#F3F4F6';
const BOX_BORDER = '#D1D5DB';
const ICON_TAG = '#2196F3';
const ICON_LOCATION = '#22C55E';

function locationSlug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
}

export default function ReelEditCaption() {
  const insets = useSafeAreaInsets();
  const keyboardPad = useKeyboardPadding();
  const { width: winW, height: winH, gutter, contentMax, tablet, landscape, touchTarget } = useLayout();
  const twoColumn = tablet && landscape;
  const videoHeight = tablet
    ? Math.min(460, Math.max(260, winH * 0.48))
    : Math.min(260, Math.max(170, winH * 0.28));
  const pageMax = tablet ? Math.min(winW, contentMax) : contentMax;
  const params = useLocalSearchParams<{ reelId?: string }>();
  const reelId = typeof params.reelId === 'string' ? params.reelId : '';

  const reels = useReelsStore((state) => state.reels);
  const status = useReelsStore((state) => state.status);
  const load = useReelsStore((state) => state.load);
  const reel = reels.find((item) => item.id === reelId);

  const tags = useCreateStore((state) => state.tags);
  const location = useCreateStore((state) => state.location);

  const [caption, setCaption] = useState('');
  const invalidCaption = captionIssue(caption);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seeded = useRef<string | null>(null);
  const originalLocation = useRef<{ id?: string; name?: string } | null>(null);
  const originalTags = useRef<string>('[]');
  const inFlight = useRef(false);

  useEffect(() => {
    if (!reel && status === 'idle') void load();
  }, [load, reel, status]);

  // Load the reel's current caption, tags and location once on entry.
  useEffect(() => {
    if (!reel || seeded.current === reel.id) return;
    seeded.current = reel.id;
    setCaption(reel.caption);
    const store = useCreateStore.getState();
    for (const old of [...store.tags]) store.removeTag(old.id);
    for (const pin of reel.tagPins) {
      store.addTag({
        id: `edit-${reel.id}-${pin.username}`,
        username: pin.username,
        x: pin.x,
        y: pin.y,
        time: pin.time ?? 0,
        track: pin.track ?? [{ t: pin.time ?? 0, x: pin.x, y: pin.y }],
      });
    }
    originalTags.current = JSON.stringify(
      reel.tagPins.map((pin) => [pin.username, pin.x, pin.y, pin.time ?? 0])
    );
    originalLocation.current = reel.location ? { id: reel.locationId, name: reel.location } : null;
    if (reel.location) {
      const [namePart, ...restParts] = reel.location.split(',');
      const name = namePart.trim() || reel.location;
      const country = restParts.join(',').trim();
      store.setLocation({
        id: reel.locationId ?? locationSlug(name),
        name,
        subtitle: country,
        address: reel.location,
        city: name,
        country,
      });
    } else {
      store.setLocation(null);
    }
  }, [reel]);

  // Refresh the rows when coming back from Tag People or Add Location.
  useFocusEffect(
    useCallback(() => {
      setError(null);
    }, [])
  );

  const goReels = useCallback(() => {
    const store = useReelsStore.getState();
    const index = store.reels.findIndex((item) => item.id === reelId);
    if (index >= 0) store.setCurrentIndex(index);
    router.replace('/reels' as never);
  }, [reelId]);

  const onBack = () => {
    // Discard the draft: the old caption, tags and location stay.
    goReels();
  };

  const onDone = async () => {
    if (!reel || inFlight.current || invalidCaption) return;
    inFlight.current = true;
    setSaving(true);
    setError(null);
    const text = caption;
    const profileUsers = useProfileStore.getState().users;
    const pins: ReelTagPin[] = tags.map((tag) => {
      const user = profileUsers[tag.username];
      return {
        username: tag.username,
        ...(user?.id ? { userId: user.id } : {}),
        ...(user?.displayName ? { displayName: user.displayName } : {}),
        ...(typeof user?.avatar === 'string' && user.avatar ? { avatarUrl: user.avatar } : {}),
        ...(typeof user?.isVerified === 'boolean' ? { isVerified: user.isVerified } : {}),
        ...(typeof user?.isPrivate === 'boolean' ? { isPrivate: user.isPrivate } : {}),
        ...(user?.verifiedLabel ? { category: user.verifiedLabel } : {}),
        x: tag.x,
        y: tag.y,
        time: tag.time ?? 0,
        track: tag.track ?? [],
      };
    });
    const nextLocation = location
      ? { name: location.name, id: location.id }
      : null;
    const locationChanged =
      (nextLocation?.name ?? null) !== (originalLocation.current?.name ?? null) ||
      (nextLocation?.id ?? null) !== (originalLocation.current?.id ?? null);
    const tagsChanged =
      JSON.stringify(pins.map((pin) => [pin.username, pin.x, pin.y, pin.time ?? 0])) !== originalTags.current;
    try {
      await updatePostCaption(reel.id, text, {
        ...(locationChanged ? { locationId: nextLocation ? nextLocation.id : null } : {}),
        ...(tagsChanged ? {
          taggedUsers: pins.map((pin) => ({
            username: pin.username,
            ...(pin.userId ? { user_id: pin.userId } : {}),
            x: pin.x,
            y: pin.y,
            time: pin.time ?? 0,
            track: pin.track ?? [],
          })),
        } : {}),
      });
      // Export the new caption, tags and location with the same video to
      // Reels, Profile > Reels, Feed and Explore.
      useFeedStore.getState().updatePostEdits(reel.id, {
        caption: text,
        taggedUsers: pins.map((pin) => pin.username),
        location: nextLocation?.name,
        locationId: nextLocation?.id,
      });
      useReelsStore.getState().updateReelEdits(reel.id, {
        caption: text,
        tagPins: pins,
        tagged: pins.map((pin) => pin.username),
        location: nextLocation?.name,
        locationId: nextLocation?.id,
      });
      useProfileStore.getState().updatePostCaption(reel.id, text);
      useProfileStore.getState().updateReelEdits(reel.id, {
        caption: text,
        tagPins: pins,
        tagged: pins.map((pin) => pin.username),
        location: nextLocation?.name ?? '',
        locationId: nextLocation?.id,
      });
      void useExploreStore.getState().refresh();
      goReels();
    } catch {
      setError('Could not save the caption. Try again.');
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  };

  const tagValue = tags.length
    ? `Tagged ${tags.length} ${tags.length === 1 ? 'person' : 'people'}`
    : undefined;
  const locationValue = location
    ? [location.name, location.country].filter(Boolean).join(', ')
    : undefined;

  if (!reel) {
    return (
      <View style={[styles.root, { paddingTop: insets.top }]}>
        <View style={styles.topBar}>
          <Pressable style={styles.topIcon} onPress={onBack} accessibilityRole="button" accessibilityLabel="Back to Reels">
            <Ionicons name="chevron-back" size={30} color={TEXT} />
          </Pressable>
          <Text style={styles.topTitle}>Edit caption</Text>
          <View style={styles.topIcon} />
        </View>
        <View style={styles.loadingBox}>
          {status === 'loading' ? <ActivityIndicator color={BLUE} /> : <Text style={styles.loadingText}>Reel not found.</Text>}
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* Top bar: Back, Edit caption, Done */}
      <View style={styles.topBar}>
        <Pressable style={styles.topIcon} onPress={onBack} accessibilityRole="button" accessibilityLabel="Back to Reels, keep old caption">
          <Ionicons name="chevron-back" size={30} color={TEXT} />
        </Pressable>
        <Text style={styles.topTitle}>Edit caption</Text>
        <Pressable
          style={styles.topIcon}
          onPress={() => void onDone()}
          disabled={saving || !!invalidCaption}
          accessibilityRole="button"
          accessibilityLabel="Done, save caption">
          <Text style={[styles.topDone, saving ? styles.disabled : null]}>{saving ? 'Saving…' : 'Done'}</Text>
        </Pressable>
      </View>

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          style={styles.flex}
          contentContainerStyle={{ paddingBottom: insets.bottom + 24 + keyboardPad }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
          showsVerticalScrollIndicator={false}>
          <View style={[styles.editBody, { maxWidth: pageMax, paddingHorizontal: gutter }, twoColumn ? styles.editBodyRow : null]}>
          {/* The user's posted reel: real video, or its cover while it loads */}
          <Pressable style={[styles.videoBox, { height: videoHeight }, twoColumn ? styles.videoBoxWide : null]} onPress={goReels} accessibilityRole="button" accessibilityLabel="Open your reel">
            {typeof reel.video === 'string' && reel.video ? (
              <Video
                key={reel.video}
                source={{ uri: reel.video }}
                style={styles.userVideo}
                resizeMode={ResizeMode.CONTAIN}
                isMuted
                isLooping
                shouldPlay
                useNativeControls={false}
              />
            ) : reel.poster ? (
              <Image
                source={typeof reel.poster === 'string' ? { uri: reel.poster } : reel.poster}
                style={styles.userVideo}
                resizeMode="contain"
              />
            ) : (
              <View style={styles.emptyVideo} pointerEvents="none">
                <Ionicons name="videocam-outline" size={tablet ? 68 : 56} color={BOX_BORDER} />
                <Text style={styles.emptyText}>Your video</Text>
              </View>
            )}
          </Pressable>

          <View style={[styles.fieldsCol, twoColumn ? styles.fieldsColWide : null]}>
          {/* Edit caption: empty until the reel caption loads; user types */}
          <View style={[styles.captionSection, { paddingHorizontal: twoColumn ? 0 : 16 }]}>
            <TextInput
              style={styles.captionInput}
              value={caption}
              onChangeText={(value) => setCaption(limitTextEdit(caption, value, CAPTION_LIMIT))}
              placeholder="Edit caption..."
              placeholderTextColor={MUTED}
              multiline
              textAlignVertical="top"
              editable={!saving}
              accessibilityLabel="Edit caption"
            />
            {invalidCaption ? <Text accessibilityLiveRegion="polite">{invalidCaption}</Text> : null}
          </View>

          {/* Editable rows: Tag people + Add location */}
          <View style={styles.rows}>
            <Pressable
              style={styles.row}
              onPress={() => router.push('/create/tag-people?reel=1' as never)}
              accessibilityRole="button"
              accessibilityLabel={tagValue ? `Tag people, ${tagValue}` : 'Tag people'}>
              <Ionicons name="person-add-outline" size={25} color={ICON_TAG} />
              <Text style={styles.rowLabel} numberOfLines={1}>Tag people</Text>
              {tagValue ? <Text style={styles.rowValue} numberOfLines={1}>{tagValue}</Text> : null}
              <Ionicons name="chevron-forward" size={20} color={MUTED} />
            </Pressable>
            <Pressable
              style={[styles.row, styles.rowLast]}
              onPress={() => router.push('/create/add-location' as never)}
              accessibilityRole="button"
              accessibilityLabel={locationValue ? `Add location, ${locationValue}` : 'Add location'}>
              <Ionicons name="location-outline" size={25} color={ICON_LOCATION} />
              <Text style={styles.rowLabel} numberOfLines={1}>Add location</Text>
              {locationValue ? <Text style={styles.rowValue} numberOfLines={1}>{locationValue}</Text> : null}
              {location ? (
                <Pressable onPress={() => { useCreateStore.getState().setLocation(null); }} hitSlop={10}
                  accessibilityRole="button" accessibilityLabel="Remove location"
                  style={{ minWidth: 36, minHeight: 36, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name="close-circle" size={20} color={MUTED} />
                </Pressable>
              ) : null}
              <Ionicons name="chevron-forward" size={20} color={MUTED} />
            </Pressable>
          </View>

          {error ? <Text style={styles.errorText}>{error}</Text> : null}
          </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Bottom Done */}
      <View style={[styles.bottomBar, { paddingBottom: insets.bottom + 12, paddingHorizontal: gutter }]}>
        <Pressable
          style={[styles.doneBtn, { minHeight: touchTarget === 48 ? 52 : 50, maxWidth: pageMax, alignSelf: 'center', width: '100%' }, saving ? styles.disabled : null]}
          onPress={() => void onDone()}
          disabled={saving || !!invalidCaption}
          accessibilityRole="button"
          accessibilityLabel="Done, save caption">
          <Text style={styles.doneText}>{saving ? 'Saving…' : 'Done'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: WHITE },
  flex: { flex: 1 },
  topBar: {
    height: 58,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: LINE,
  },
  topIcon: {
    minWidth: 64,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  topTitle: {
    flex: 1,
    textAlign: 'center',
    color: TEXT,
    fontSize: 19,
    fontFamily: fonts2026.sansBold,
  },
  topDone: {
    color: BLUE,
    fontSize: 17,
    fontFamily: fonts2026.sansBold,
  },
  disabled: { opacity: 0.5 },
  editBody: { width: '100%', alignSelf: 'center' },
  editBodyRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 24, paddingTop: 8 },
  videoBoxWide: { flex: 1.05, marginTop: 6 },
  fieldsCol: { width: '100%' },
  fieldsColWide: { flex: 1.1, minWidth: 300 },
  videoBox: {
    marginHorizontal: 0,
    marginTop: 14,
    borderRadius: 18,
    backgroundColor: BOX_BG,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: BOX_BORDER,
    overflow: 'hidden',
  },
  userVideo: { width: '100%', height: '100%' },
  emptyVideo: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  emptyText: { color: MUTED, fontSize: 14, fontFamily: fonts2026.sansMedium },
  captionSection: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 6,
  },
  captionInput: {
    minHeight: 92,
    color: TEXT,
    fontSize: 17,
    lineHeight: 24,
    fontFamily: fonts2026.sans,
    paddingVertical: 4,
  },
  rows: {
    marginTop: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: LINE,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 58,
    paddingHorizontal: 18,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: LINE,
  },
  rowLast: { borderBottomWidth: 0 },
  rowLabel: {
    flex: 1,
    color: TEXT,
    fontSize: 16,
    fontFamily: fonts2026.sansSemiBold,
  },
  rowValue: {
    maxWidth: '42%',
    color: MUTED,
    fontSize: 14,
    fontFamily: fonts2026.sans,
  },
  errorText: {
    color: '#EF4444',
    fontSize: 14,
    textAlign: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    fontFamily: fonts2026.sansMedium,
  },
  bottomBar: {
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: LINE,
    backgroundColor: WHITE,
  },
  doneBtn: {
    height: 50,
    borderRadius: 12,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneText: {
    color: WHITE,
    fontSize: 17,
    fontFamily: fonts2026.sansBold,
  },
  loadingBox: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  loadingText: { color: MUTED, fontSize: 15, fontFamily: fonts2026.sans },
});
