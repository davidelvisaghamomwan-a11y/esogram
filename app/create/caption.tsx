/**
 * Caption step — /create/caption (esogram://create/caption)
 *
 * The last stop of the flow. Share publishes:
 *   POST /api/uploads -> POST /api/posts -> the device store -> /post/:newPostId
 * A post reaches the feed only when the Worker has the row, because the home
 * screen reads GET /api/home. Without an API the post stays on the device.
 *
 * Sub-links, all functional:
 *   Tag People        -> /create/tag-people
 *   Add Location      -> /create/add-location
 *   Add Music         -> /create/add-music
 *   Add Reminder      -> sheet with quick choices
 *   Advanced Settings -> /create/advanced-settings
 */
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useCreateStore, type CreateAudience } from '@/store/createStore';
import { useTagStore } from '@/store/tagStore';
import { ApiError, createPost } from '@/lib/api';
import { attachPostLocation } from '@/lib/locationApi';
import { createPosterFrame, isUploadApiConfigured, uploadMedia } from '@/lib/uploads';
import { useFeedStore } from '@/store/feedStore';
import { useFeedVideoStore } from '@/store/feedVideoStore';
import { feedPostFromRow, type PostRow } from '@/lib/feed';
import { useLocationStore } from '@/store/locationStore';
import { useProfileStore } from '@/store/profileStore';
import { useReelsStore } from '@/store/reelsStore';
import { guardRestrictedAction } from '@/lib/restrictedActions';
import { CreateHeader } from '@/components/create/ui';
import { CaptionText } from '@/components/profile/CaptionText';
import { ListRow, Notice, PrimaryButton, Sheet, useNotice } from '@/components/profile/ui';
import { generatePostLink } from '@/utils/deepLink';
import { go, goBack, goReplace } from '@/utils/navigation';

const AUDIENCES: CreateAudience[] = ['Everyone', 'Followers only', 'Close friends'];
const REMINDERS = ['In 1 hour', 'Tonight', 'Tomorrow morning', 'Next week'];

export default function CreateCaptionScreen() {
  const params = useLocalSearchParams<{
    kind?: string;
    effectId?: string;
    audioId?: string;
    audioName?: string;
  }>();
  const effectId = typeof params.effectId === 'string' ? params.effectId : undefined;
  const audioId = typeof params.audioId === 'string' ? params.audioId : undefined;
  const audioName = typeof params.audioName === 'string' ? params.audioName : undefined;
  const theme = useTheme();
  const { gutter } = useLayout();
  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const addPost = useProfileStore((state) => state.addPost);
  const addReel = useProfileStore((state) => state.addReel);
  const addHighlight = useProfileStore((state) => state.addHighlight);

  const kind = useCreateStore((state) => state.kind);
  const media = useCreateStore((state) => state.media);
  const caption = useCreateStore((state) => state.caption);
  const tags = useCreateStore((state) => state.tags);
  const location = useCreateStore((state) => state.location);
  const addLocationByDefault = useLocationStore((state) => state.addByDefault);
  const recentLocationIds = useLocationStore((state) => state.recentIds);
  const knownLocations = useLocationStore((state) => state.locations);
  const suggestedLocation =
    addLocationByDefault && !location && recentLocationIds[0]
      ? knownLocations[recentLocationIds[0]]
      : null;
  const music = useCreateStore((state) => state.music);
  const reminder = useCreateStore((state) => state.reminder);
  const settings = useCreateStore((state) => state.settings);
  const reelCover = useCreateStore((state) => state.reelCover);
  const shareTo = useCreateStore((state) => state.shareTo);
  const audience = useCreateStore((state) => state.audience);
  const setCaption = useCreateStore((state) => state.setCaption);
  const setShareTo = useCreateStore((state) => state.setShareTo);
  const setAudience = useCreateStore((state) => state.setAudience);
  const setReminder = useCreateStore((state) => state.setReminder);
  const setProgress = useCreateStore((state) => state.setProgress);
  const saveDraft = useCreateStore((state) => state.saveDraft);
  const clearCreate = useCreateStore((state) => state.clearCreate);
  const { notice, show } = useNotice();

  const [audienceSheet, setAudienceSheet] = useState(false);
  const [reminderSheet, setReminderSheet] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [shareStage, setShareStage] = useState('');
  const inputRef = useRef<TextInput>(null);

  const flow = typeof params.kind === 'string' ? params.kind : kind;
  const isReel = kind === 'reel' || flow === 'reel';
  const isStory = kind === 'story' || flow === 'story';

  // "@alex" or "#travel" at the end of the caption drives the suggestion list.
  const token = useMemo(() => {
    const match = /(^|\s)([@#])([\w.]*)$/.exec(caption);
    if (!match) return null;
    return { symbol: match[2], query: match[3].toLowerCase(), start: caption.length - match[3].length - 1 };
  }, [caption]);

  const mentionMatches = useMemo(() => {
    if (!token || token.symbol !== '@') return [];
    return Object.values(users)
      .filter((user) => user.username.includes(token.query))
      .slice(0, 5);
  }, [token, users]);

  const hashtagMatches = useMemo(() => {
    if (!token || token.symbol !== '#') return [];
    const pool = ['travel', 'food', 'gym', 'lagos', 'vibes', 'photography', 'reels', 'story'];
    const needle = token.query || '';
    return pool.filter((tag) => tag.includes(needle)).slice(0, 5);
  }, [token]);

  const insert = (value: string) => {
    if (!token) return;
    const before = caption.slice(0, token.start);
    setCaption(`${before}${token.symbol}${value} `);
    inputRef.current?.focus();
  };

  // A reminder is only text in this build; the sheet explains what it will do.
  useEffect(() => {
    const timer = setTimeout(() => setProgress(0), 600);
    return () => clearTimeout(timer);
  }, [setProgress]);

  const publish = async () => {
    if (publishing) return;
    if (!guardRestrictedAction('post')) return;
    if (!media.length) {
      show('Add a photo first.');
      return;
    }
    setPublishing(true);
    setShareStage('Preparing your post…');

    try {

      if (isReel) {
        // The cover chosen in the reel editor becomes the still the grid shows.
        const reelId = addReel(reelCover ?? media[0].uri, caption, {
          // A recorded video plays in the player; a photo stays a poster frame.
          video: media[0].type === 'video' ? media[0].uri : undefined,
          effectId,
          audioId,
          audioName: audioName ?? (audioId ? `Track · ${audioId}` : undefined),
        });
        clearCreate();
        show('Your reel has been shared');
        // The Reels player reads its own store: load it with the new reel.
        await useReelsStore.getState().load();
        // Open the reel page on the new video, so it plays at once.
        goReplace(reelId ? `/reel/${reelId}` : '/reels');
        return;
      }
      if (isStory) {
        addHighlight('Your story', media[0].uri);
        clearCreate();
        show('Your story is live');
        goReplace(`/profile/${me}`);
        return;
      }

      const asset = media[0];
      // Publish to the Worker first: the R2 object and the D1 row are what
      // GET /api/home returns. A device-only post never shows in the feed.
      let imageUrl = asset.uri;
      let createdRow: PostRow | null = null;
      if (isUploadApiConfigured) {
        const isQuickTime = asset.type === 'video' &&
          (/\.mov(?:[?#]|$)/i.test(asset.uri) || (Platform.OS === 'ios' && !/\.mp4(?:[?#]|$)/i.test(asset.uri)));
        const picked = {
          uri: asset.uri,
          kind: asset.type,
          fileName: `post-${Date.now()}.${asset.type === 'video' ? (isQuickTime ? 'mov' : 'mp4') : 'jpg'}`,
          mimeType: asset.type === 'video' ? (isQuickTime ? 'video/quicktime' : 'video/mp4') : 'image/jpeg',
          width: asset.width,
          height: asset.height,
          fileSize: null,
          durationMs: asset.duration != null ? asset.duration * 1000 : null,
        };
        const frame = asset.type === 'video' ? await createPosterFrame(picked) : null;
        if (asset.type === 'video' && !frame) throw new Error('Could not create a preview for this video. Try another video.');
        setShareStage(asset.type === 'video' ? 'Uploading video…' : 'Uploading photo…');
        const uploaded = await uploadMedia(picked);
        imageUrl = uploaded.url;
        const posterKey = frame ? (await uploadMedia(frame)).key : null;
        setShareStage('Sharing your post…');
        const { moderation, row } = await createPost({
          imageKey: uploaded.key,
          mediaUrl: uploaded.url,
          mediaType: asset.type,
          posterKey,
          posterUrl: null,
          caption: caption.trim(),
          tags: (caption.match(/#[\w.]+/g) ?? []).map((tag) => tag.slice(1)),
          audio: audioId
            ? { id: audioId, name: audioName ?? audioId, artist: '', artworkUrl: null }
            : null,
        });
        createdRow = row ?? null;
        if (moderation?.status) {
          show(
            moderation.status === 'blocked'
              ? 'This photo cannot be shared.'
              : 'Your post is under review. It is not in the feed yet.'
          );
          return;
        }
      }
      // Show the stored post at the top of the feed at once, with the same id
      // and media URL the Worker returned, so a photo or video is not missing
      // until the next refresh.
      if (createdRow) {
        const createdPost = feedPostFromRow(createdRow);
        useFeedStore.getState().prependPost(createdPost);
        if (asset.type === 'video') useFeedVideoStore.getState().rememberPost(createdPost);
      }
      const id = addPost(imageUrl, caption, {
        id: createdRow?.id,
        locationId: location?.id,
        locationName: location?.name,
        tagged: tags.map((tag) => tag.username),
        // The audience sheet wrote “Close friends”; the post carries the rule.
        audience: audience === 'Close friends' ? 'close_friends' : 'everyone',
      });
      // Keep x/y points for the feed chips and the Tagged tab.
      useTagStore.getState().savePostTags(id, tags);
      // The home screen reads GET /api/home, so refresh it with the new row.
      void useFeedStore.getState().refresh();
      // Best effort: POST /posts/:id/location, so the place also lives on the row.
      if (location) void attachPostLocation(id, location.id).catch(() => {});
      clearCreate();
      show('Your post has been shared');
      // Remove the create screens so Back from the profile returns to the feed.
      if (router.canDismiss()) router.dismissAll();
      router.navigate('/home');
      go(`/profile/${encodeURIComponent(me)}?tab=posts`);

      const targets = [shareTo.whatsapp && 'WhatsApp'].filter(Boolean);
      if (targets.length) {
        await Share.share({ message: `${caption}\n${generatePostLink(id)}` }).catch(() => {});
      }
    } catch (error) {
      setProgress(0);
      saveDraft();
      const reason = error instanceof ApiError || (error instanceof Error && error.message.startsWith('Could not create a preview'))
        ? error.message
        : 'Check your connection and try again.';
      Alert.alert('Failed to share', `${reason}\n\nYour changes were saved to Drafts.`, [
        { text: 'OK' },
        { text: 'Open drafts', onPress: () => go('/create/drafts') },
      ]);
    } finally {
      setShareStage('');
      setPublishing(false);
    }
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <CreateHeader
        title={isReel ? 'New Reel' : isStory ? 'New Story' : 'New Post'}
        onBack={() => goBack('/create/edit')}
        right={
          <Pressable
            onPress={() => void publish()}
            disabled={publishing}
            style={styles.headerAction}
            accessibilityRole="button"
            accessibilityLabel="Share">
            <Text style={[styles.headerActionText, { color: publishing ? theme.textMuted : theme.accent }]}>
              {publishing ? 'Sharing…' : 'Share'}
            </Text>
          </Pressable>
        }
      />
      {publishing ? (
        <View accessibilityRole="progressbar" style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: gutter }}>
          <ActivityIndicator color={theme.accent} />
          <Text style={{ color: theme.textMuted }}>{shareStage}</Text>
        </View>
      ) : null}

      <ScrollView contentContainerStyle={{ padding: gutter, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
        <View style={styles.topRow}>
          {media[0] ? (
            <Image source={{ uri: media[0].uri }} style={styles.thumb} />
          ) : (
            <View style={[styles.thumb, { backgroundColor: theme.skeleton }]} />
          )}
          <TextInput
            ref={inputRef}
            value={caption}
            onChangeText={setCaption}
            placeholder="Write a caption… use #tags and @mentions"
            placeholderTextColor={theme.textMuted}
            multiline
            maxLength={2200}
            style={[styles.captionInput, { color: theme.text, borderColor: theme.border }]}
          />
        </View>

        {/* Live caption preview: #tags and @mentions are blue and tappable */}
        {caption ? (
          <View style={styles.previewBox}>
            <CaptionText caption={caption} style={[styles.previewText, { color: theme.text }]} />
          </View>
        ) : null}

        {mentionMatches.length ? (
          <View style={[styles.suggest, { borderColor: theme.border }]}>
            {mentionMatches.map((user) => (
              <ListRow
                key={user.username}
                title={user.username}
                subtitle={user.displayName}
                onPress={() => insert(user.username)}
              />
            ))}
          </View>
        ) : null}

        {hashtagMatches.length ? (
          <View style={[styles.suggest, { borderColor: theme.border }]}>
            {hashtagMatches.map((tag) => (
              <ListRow key={tag} title={`#${tag}`} onPress={() => insert(tag)} />
            ))}
          </View>
        ) : null}

        {/* Sub-links */}
        <View style={styles.rows}>
          <ListRow
            title="Tag people"
            subtitle={tags.length ? tags.map((tag) => `@${tag.username}`).join(', ') : 'Add people to this post'}
            icon="person-add-outline"
            onPress={() => go('/create/tag-people')}
          />
          <ListRow
            title="Add location"
            subtitle={
              location
                ? location.name
                : suggestedLocation
                  ? `Suggested: ${suggestedLocation.name}`
                  : 'Where was this taken?'
            }
            icon="location-outline"
            onPress={() => go('/create/add-location')}
          />
          <ListRow
            title="Add music"
            subtitle={music ? `${music.title} · ${music.artist}` : 'Pick a track'}
            icon="musical-notes-outline"
            onPress={() => go('/create/add-music')}
          />
          <ListRow
            title="Add reminder"
            subtitle={reminder ?? 'Get a reminder to check this post'}
            icon="alarm-outline"
            onPress={() => setReminderSheet(true)}
          />
          <ListRow
            title="Advanced settings"
            subtitle={
              settings.disableComments
                ? 'Comments off · likes hidden'
                : settings.hideLikes
                  ? 'Like counts hidden'
                  : 'Comments, likes, remixing'
            }
            icon="options-outline"
            onPress={() => go('/create/advanced-settings')}
          />
          <ListRow
            title="Audience"
            subtitle={audience}
            icon="people-outline"
            onPress={() => setAudienceSheet(true)}
          />
        </View>

        {/* Share to other apps */}
        <Text style={[styles.section, { color: theme.textMuted }]}>Also share to</Text>
        {(
          [['whatsapp', 'WhatsApp']] as const
        ).map(([key, label]) => (
          <View key={key} style={[styles.switchRow, { borderBottomColor: theme.border }]}>
            <Text style={[styles.switchLabel, { color: theme.text }]}>{label}</Text>
            <Switch
              value={shareTo[key]}
              onValueChange={(value) => setShareTo(key, value)}
              trackColor={{ true: theme.accent }}
              accessibilityLabel={`Share to ${label}`}
            />
          </View>
        ))}

        <View style={{ height: 16 }} />
        <PrimaryButton
          label={publishing ? 'Sharing…' : isReel ? 'Share reel' : isStory ? 'Share story' : 'Share post'}
          onPress={() => void publish()}
          disabled={publishing}
        />
        <View style={{ height: 8 }} />
        <PrimaryButton
          label="Save as draft"
          variant="secondary"
          onPress={() => {
            saveDraft();
            show('Saved to Drafts');
            setTimeout(() => goReplace(`/profile/${me}`), 700);
          }}
        />
      </ScrollView>

      <Sheet visible={audienceSheet} onClose={() => setAudienceSheet(false)} title="Who can see this">
        {AUDIENCES.map((item) => (
          <ListRow
            key={item}
            title={item}
            onPress={() => {
              setAudience(item);
              setAudienceSheet(false);
            }}
            right={audience === item ? <Ionicons name="checkmark" size={20} color={theme.accent} /> : undefined}
          />
        ))}
      </Sheet>

      <Sheet visible={reminderSheet} onClose={() => setReminderSheet(false)} title="Remind me">
        {REMINDERS.map((item) => (
          <ListRow
            key={item}
            title={item}
            onPress={() => {
              setReminder(item);
              setReminderSheet(false);
              show(`Reminder set: ${item}`);
            }}
          />
        ))}
        {reminder ? (
          <ListRow
            title="Remove reminder"
            destructive
            onPress={() => {
              setReminder(null);
              setReminderSheet(false);
            }}
          />
        ) : null}
      </Sheet>

      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  headerAction: { paddingHorizontal: 14, paddingVertical: 10 },
  headerActionText: { fontSize: 15, fontWeight: '700' },
  topRow: { flexDirection: 'row', gap: 12, marginTop: 8 },
  thumb: { width: 84, height: 84, borderRadius: 6 },
  captionInput: { flex: 1, minHeight: 84, fontSize: 15, textAlignVertical: 'top' },
  previewBox: { paddingVertical: 10 },
  previewText: { fontSize: 14, lineHeight: 20 },
  suggest: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, paddingHorizontal: 10 },
  rows: { marginTop: 12 },
  section: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', marginTop: 18, marginBottom: 4 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  switchLabel: { fontSize: 15 },
});
