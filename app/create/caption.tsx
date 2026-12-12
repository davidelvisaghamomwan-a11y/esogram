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
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Image,
  KeyboardAvoidingView,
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
import { createPost, updatePostCaption } from '@/lib/api';
import { attachPostLocation } from '@/lib/locationApi';
import { toImageSource } from '@/lib/feed';
import { isUploadApiConfigured, uploadMedia } from '@/lib/uploads';
import {
  QUALITY_LABELS,
  QUALITY_ORDER,
  describeBytes,
  describeSavings,
  loadQualityChoice,
  optimizeMedia,
  saveQualityChoice,
  type OptimizedMedia,
  type QualityChoice,
} from '@/lib/media';
import { useFeedStore } from '@/store/feedStore';
import { feedPostFromRow, type PostRow } from '@/lib/feed';
import { useLocationStore } from '@/store/locationStore';
import { useProfileStore } from '@/store/profileStore';
import { useReelsStore } from '@/store/reelsStore';
import { guardRestrictedAction } from '@/lib/restrictedActions';
import { CreateHeader, ProgressBar } from '@/components/create/ui';
import { CaptionText } from '@/components/profile/CaptionText';
import { ListRow, Notice, PrimaryButton, Sheet, useNotice } from '@/components/profile/ui';
import { generatePostLink } from '@/utils/deepLink';
import { go, goBack, goProfileAfterCreate, goReplace } from '@/utils/navigation';

const AUDIENCES: CreateAudience[] = ['Everyone', 'Followers only', 'Close friends'];
const REMINDERS = ['In 1 hour', 'Tonight', 'Tomorrow morning', 'Next week'];

export default function CreateCaptionScreen() {
  const params = useLocalSearchParams<{
    kind?: string;
    effectId?: string;
    audioId?: string;
    audioName?: string;
    /** Present when the page edits a post that already exists. */
    postId?: string;
    /** The current words of that post, so the page opens with them. */
    caption?: string;
    /** The post's first picture, so the editor shows what it edits. */
    thumb?: string;
  }>();
  const editPostId = typeof params.postId === 'string' ? params.postId : '';
  // Edit mode: no picker, no draft, no new post. Only the caption changes.
  const editing = Boolean(editPostId);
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
  const progress = useCreateStore((state) => state.progress);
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
  // Smart Media Engine: the remembered quality, and what it did to this file.
  const [quality, setQuality] = useState<QualityChoice>('recommended');
  const [prepared, setPrepared] = useState<OptimizedMedia | null>(null);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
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

  // The quality a user picked last time is the one this upload starts with.
  useEffect(() => {
    let alive = true;
    void loadQualityChoice().then((choice) => {
      if (alive) setQuality(choice);
    });
    return () => {
      alive = false;
    };
  }, []);

  // Edit mode opens with the words the post has now.
  useEffect(() => {
    if (!editing) return;
    setCaption(typeof params.caption === 'string' ? params.caption : '');
    // The link carries the text; it does not change while the page is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, editPostId]);

  /** PATCH /api/posts/:id with the new caption, then open the post. */
  const saveEdit = async () => {
    if (!editPostId || saving) return;
    setSaving(true);
    const text = caption.trim();
    try {
      await updatePostCaption(editPostId, text);
      // Keep the device copy in step, so the feed shows the new words.
      useFeedStore.getState().updateCaption(editPostId, text);
      show('Your caption was saved');
      goReplace(`/post/${editPostId}`);
    } catch {
      show('Could not save the caption. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const publish = async () => {
    if (publishing) return;
    if (!guardRestrictedAction('post')) return;
    if (!media.length) {
      show('Add a photo first.');
      return;
    }
    setPublishing(true);
    setPublishError(null);
    setProgress(3);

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
        setProgress(100);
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
        setProgress(100);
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
        const picked = {
          uri: asset.uri,
          kind: asset.type,
          fileName: `post-${Date.now()}.${asset.type === 'video' ? 'mp4' : 'jpg'}`,
          mimeType: asset.type === 'video' ? 'video/mp4' : 'image/jpeg',
          width: asset.width,
          height: asset.height,
          fileSize: null,
          durationMs: asset.duration ?? null,
        };
        // Smart Media Engine: compress for the chosen quality, make the 320 px
        // and 1080 px copies, then upload. The bar follows the real work.
        const result = await optimizeMedia(picked, quality, {
          onProgress: (stage, value) => setProgress(Math.round(4 + value * 40)),
        });
        setPrepared(result);
        const uploaded = await uploadMedia(result.media, {
          onProgress: (fraction) => setProgress(Math.round(45 + fraction * 45)),
        });
        imageUrl = uploaded.url;
        const thumbUpload = result.thumbnail
          ? await uploadMedia(result.thumbnail).catch(() => null)
          : null;
        const previewUpload = result.preview
          ? await uploadMedia(result.preview).catch(() => null)
          : null;
        // A poster frame is a nicety. When the browser cannot draw one, the
        // video still publishes and the player shows its own first frame.
        let posterKey: string | null = null;
        if (asset.type === 'video' && result.poster) {
          posterKey = (await uploadMedia(result.poster).catch(() => null))?.key ?? null;
        }
        const { moderation, row } = await createPost({
          imageKey: uploaded.key,
          mediaUrl: uploaded.url,
          mediaType: asset.type,
          posterKey,
          posterUrl: null,
          thumbKey: thumbUpload?.key ?? null,
          thumbUrl: thumbUpload?.url ?? null,
          previewKey: previewUpload?.key ?? null,
          previewUrl: previewUpload?.url ?? null,
          mediaMetadata: result.metadata,
          caption: caption.trim(),
          tags: (caption.match(/#[\w.]+/g) ?? []).map((tag) => tag.slice(1)),
          // The Add Music screen stores the selected track in createStore.
          // Use that selection for photo posts and reels instead of relying only
          // on optional deep-link parameters (which are absent in the normal flow).
          audio: music
            ? { id: music.id, name: music.title, artist: music.artist, artworkUrl: null }
            : audioId
              ? { id: audioId, name: audioName ?? audioId, artist: '', artworkUrl: null }
              : null,
        });
        createdRow = row ?? null;
        // Only a blocked photo stops the flow. A sensitive post is live, but
        // other people see a warning and must tap to view it.
        if (moderation?.status === 'blocked') {
          show('This photo cannot be shared.');
          return;
        }
        if (moderation?.status === 'sensitive') {
          show('Posted. The check marked it sensitive, so other people will tap to view it.');
        }
        setProgress(96);
      }
      // Show the stored post at the top of the feed at once, with the same id
      // and media URL the Worker returned, so a photo or video is not missing
      // until the next refresh.
      if (createdRow) {
        useFeedStore.getState().prependPost(feedPostFromRow(createdRow));
      }
      const id = addPost(imageUrl, caption, {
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
      // The photo is on the profile now, so open it. The create screens leave
      // the stack: Back from the profile shows Home, not an empty editor.
      goProfileAfterCreate(me);

      const targets = [shareTo.whatsapp && 'WhatsApp'].filter(Boolean);
      if (targets.length) {
        await Share.share({ message: `${caption}\n${generatePostLink(id)}` }).catch(() => {});
      }
    } catch (error) {
      setProgress(0);
      const message = error instanceof Error ? error.message : String(error);
      setPublishError(
        message === 'cancelled'
          ? 'The upload was cancelled.'
          : `Could not share: ${message.slice(0, 120)}`
      );
      saveDraft();
      Alert.alert('Failed to share', 'Your changes were saved to Drafts.', [
        { text: 'OK' },
        { text: 'Open drafts', onPress: () => go('/create/drafts') },
      ]);
    } finally {
      setPublishing(false);
    }
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <KeyboardAvoidingView
        style={styles.screen}
        enabled
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}>
      <CreateHeader
        title={
          editing ? 'Edit post' : isReel ? 'New Reel' : isStory ? 'New Story' : 'New Post'
        }
        onBack={() => (editing ? goBack(`/post/${editPostId}`) : goBack('/create/edit'))}
        right={
          <Pressable
            onPress={() => void (editing ? saveEdit() : publish())}
            disabled={editing ? saving : publishing}
            style={styles.headerAction}
            accessibilityRole="button"
            accessibilityLabel={editing ? 'Save caption' : 'Share'}>
            <Text
              style={[
                styles.headerActionText,
                { color: (editing ? saving : publishing) ? theme.textMuted : theme.accent },
              ]}>
              {editing ? (saving ? 'Saving…' : 'Save') : publishing ? 'Sharing…' : 'Share'}
            </Text>
          </Pressable>
        }
      />
      {editing ? null : <ProgressBar value={progress} />}

      <ScrollView
        contentContainerStyle={{ padding: gutter, paddingBottom: 280 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}>
        {editing && typeof params.thumb === 'string' && params.thumb ? (
          <Image
            source={toImageSource(params.thumb)}
            style={styles.editImage}
            resizeMode="cover"
            accessibilityLabel="Post photo"
          />
        ) : null}

        <View style={styles.topRow}>
          {editing ? null : media[0] ? (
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

        {/* Media quality: changeable until Share is pressed. */}
        {editing || !media.length ? null : (
          <View style={styles.qualityBlock}>
            <Text style={[styles.section, { color: theme.textMuted }]}>Media quality</Text>
            <View style={styles.qualityChips}>
              {QUALITY_ORDER.map((choice) => {
                const active = choice === quality;
                return (
                  <Pressable
                    key={choice}
                    onPress={() => {
                      setQuality(choice);
                      setPrepared(null);
                      void saveQualityChoice(choice);
                    }}
                    disabled={publishing}
                    style={[
                      styles.chip,
                      {
                        borderColor: active ? theme.accent : theme.border,
                        backgroundColor: active ? theme.surface : 'transparent',
                      },
                    ]}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={QUALITY_LABELS[choice].title}>
                    <Text
                      style={[
                        styles.chipText,
                        { color: active ? theme.text : theme.textMuted },
                      ]}>
                      {QUALITY_LABELS[choice].title}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={[styles.qualityNote, { color: theme.textMuted }]}>
              {QUALITY_LABELS[quality].body}
            </Text>
            {prepared ? (
              <Text style={[styles.qualityNote, { color: theme.textMuted }]}>
                {describeBytes(prepared.metadata.original_bytes)} →{' '}
                {describeBytes(prepared.metadata.optimized_bytes)} ·{' '}
                {prepared.report.compressed
                  ? describeSavings(prepared.report.savedBytes, prepared.report.savedPercent)
                  : 'no compression'}
              </Text>
            ) : null}
            {publishError ? (
              <Text style={[styles.qualityNote, { color: theme.danger }]}>{publishError}</Text>
            ) : null}
          </View>
        )}

        {/* Sub-links belong to a new post, not to a caption edit. */}
        {editing ? null : (
        <>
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
        </>
        )}

        <View style={{ height: 16 }} />
        {editing ? (
          <PrimaryButton
            label={saving ? 'Saving…' : 'Save changes'}
            onPress={() => void saveEdit()}
            disabled={saving}
          />
        ) : (
          <>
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
          </>
        )}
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
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  headerAction: { paddingHorizontal: 14, paddingVertical: 10 },
  headerActionText: { fontSize: 15, fontWeight: '700' },
  topRow: { flexDirection: 'row', gap: 12, marginTop: 8 },
  qualityBlock: { marginTop: 16, gap: 8 },
  qualityChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    minHeight: 40,
    justifyContent: 'center',
  },
  chipText: { fontSize: 13, fontWeight: '700' },
  qualityNote: { fontSize: 12, lineHeight: 17 },
  editImage: {
    width: '100%',
    aspectRatio: 4 / 5,
    borderRadius: 10,
    marginTop: 8,
    backgroundColor: '#EFEFEF',
  },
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
