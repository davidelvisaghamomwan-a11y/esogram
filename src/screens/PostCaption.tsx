/**
 * Esogram POST — CAPTION / SHARE Page (new Post flow, MAIN).
 *
 *   ┌──────────────────────────────────┐
 *   │ <       New post        [Share]  │  white top bar
 *   ├──────────────────────────────────┤
 *   │ [gray]  Write a caption…         │  thumbnail + caption input
 *   ├──────────────────────────────────┤
 *   │ Tag people                    >  │
 *   │ Add location                  >  │
 *   │ Add music                     >  │
 *   │ Also share to Facebook     (off) │
 *   │ Add reminder                  >  │
 *   │ Add AI label                  >  │
 *   ├──────────────────────────────────┤
 *   │ Audience          Everyone    >  │
 *   │ Advanced settings             >  │
 *   └──────────────────────────────────┘
 *
 * Only the ONE selected photo from the Filters page is shown, as a real
 * thumbnail. The gallery is never loaded here.
 *
 * Back returns to Filters and keeps the caption (createStore). Share uploads
 * the photo with crop + filter + caption, then opens Home and shows the toast
 * "Your post was shared".
 */
import { CAPTION_LIMIT, captionIssue, limitTextEdit } from '@/lib/textLimits';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useKeyboardPadding } from '@/lib/hooks/useKeyboardPadding';
import { useLayout } from '@/lib/layout';
import { publishSinglePhotoPost } from '@/lib/media/publishPost';
import { useAiUploadStore } from '@/store/aiUploadStore';
import { requestHomePostFocus } from '@/lib/postFocus';
import { guardRestrictedAction } from '@/lib/restrictedActions';
import { useCreateStore } from '@/store/createStore';
import { useLocationStore } from '@/store/locationStore';
import { useFeedStore } from '@/store/feedStore';
import { useExploreStore } from '@/store/exploreStore';
import { fonts2026 } from '../theme/fonts2026';
import { backToPostFilter, peekPostDraft, type AudienceChoice } from '../navigation/PostFlow';

const WHITE = '#FFFFFF';
const TEXT = '#111111';
const MUTED = '#8E8E8E';
const LINE = '#E5E5E5';
const BLUE = '#0095F6';
const THUMB = '#E5E5E5';

export default function PostCaption() {
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH, gutter, contentMax, tablet, landscape, touchTarget } = useLayout();
  const pageMax = tablet ? Math.min(winW, landscape ? 900 : 760) : contentMax;
  const keyboardPad = useKeyboardPadding();

  const caption = useCreateStore((state) => state.caption);
  const invalidCaption = captionIssue(caption);
  const media = useCreateStore((state) => state.media[0]);
  const setCaption = useCreateStore((state) => state.setCaption);
  const tags = useCreateStore((state) => state.tags);
  const location = useCreateStore((state) => state.location);
  const setLocation = useCreateStore((state) => state.setLocation);
  const setSelectedLocation = useLocationStore((state) => state.setSelectedLocation);
  const music = useCreateStore((state) => state.music);
  const reminder = useCreateStore((state) => state.reminder);
  const shareTo = useCreateStore((state) => state.shareTo);
  const setShareTo = useCreateStore((state) => state.setShareTo);
  const clearCreate = useCreateStore((state) => state.clearCreate);

  const focused = useIsFocused();
  const [aiLabelYes, setAiLabelYes] = useState<boolean | null>(() => {
    const current = peekPostDraft().aiLabel;
    return current ? current.isAI : null;
  });
  useEffect(() => {
    if (!focused) return;
    const current = peekPostDraft().aiLabel;
    setAiLabelYes(current ? current.isAI : null);
  }, [focused]);
  const [draftAudience, setDraftAudience] = useState<AudienceChoice>(() => peekPostDraft().audience ?? 'everyone');
  useEffect(() => {
    if (!focused) return;
    setDraftAudience(peekPostDraft().audience ?? 'everyone');
  }, [focused]);
  const audienceLabel =
    draftAudience === 'close_friends' ? 'Close Friends' : draftAudience === 'only_me' ? 'Only Me' : 'Everyone';
  const [scheduledAt, setScheduledAt] = useState<boolean>(() => Boolean(peekPostDraft().advanced?.scheduledAt));
  useEffect(() => {
    if (!focused) return;
    setScheduledAt(Boolean(peekPostDraft().advanced?.scheduledAt));
  }, [focused]);
  const [publishing, setPublishing] = useState(false);
  const [postingLabel, setPostingLabel] = useState('Posting...');

  const onBack = useCallback(() => {
    if (publishing || captionIssue(useCreateStore.getState().caption)) return;
    backToPostFilter();
  }, [publishing]);

  const onShare = useCallback(async () => {
    if (publishing) return;
    if (!guardRestrictedAction('post')) return;
    const state = useCreateStore.getState();
    const mediaItems = state.media;
    if (mediaItems.length === 0) {
      Alert.alert('Add a photo first', 'Go back and pick a photo for this post.');
      return;
    }
    const snapshot = {
      media: mediaItems,
      caption: state.caption,
      tags: state.tags,
      location: state.location,
      music: state.music,
      audience: state.audience,
      settings: state.settings,
    };
    const jobId = `post-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const now = Date.now();
    const previewUri = mediaItems[0]?.uri ?? null;
    const uploadStore = useAiUploadStore.getState();

    uploadStore.upsertJob({
      id: jobId,
      characterId: 'me',
      characterName: 'Post',
      body: snapshot.caption,
      scheduledAt: null,
      photos: [],
      video: null,
      previewUri,
      status: 'uploading',
      progress: 5,
      phase: 'Posting…',
      error: null,
      createdAt: now,
      updatedAt: now,
      resultId: null,
      resultScheduledAt: null,
    });

    setPublishing(true);
    setPostingLabel('Posting...');
    clearCreate();
    router.replace('/home' as never);

    void publishSinglePhotoPost({
      ...snapshot,
      onProgress: (value, label) => {
        const pct = Math.max(5, Math.min(99, Math.round((Number(value) || 0) * 100)));
        useAiUploadStore.getState().patchJob(jobId, {
          status: 'uploading',
          progress: pct,
          phase: label || 'Posting…',
        });
      },
    })
      .then((result) => {
        useAiUploadStore.getState().markCompleted(jobId, result.id, null);
        void useExploreStore.getState().refresh();
        useFeedStore.getState().showToast('Your post was shared');
        requestHomePostFocus(result.id);
        setTimeout(() => {
          useAiUploadStore.getState().removeJob(jobId);
        }, 2500);
      })
      .catch((error) => {
        useAiUploadStore.getState().patchJob(jobId, {
          status: 'failed',
          phase: 'Could not share',
          error: error instanceof Error ? error.message : 'Please try again.',
        });
      });
  }, [clearCreate, publishing]);

  const open = (path: string) => {
    if (publishing) return;
    router.push(path as never);
  };

  const clearLocation = () => {
    setLocation(null);
    setSelectedLocation(null);
  };
  const locationValue = location
    ? [location.name, location.country].filter(Boolean).join(', ')
    : undefined;
  const musicValue = music ? `${music.title}${music.artist ? ` · ${music.artist}` : ''}` : undefined;
  const tagValue = tags.length ? `Tagged ${tags.length} ${tags.length === 1 ? 'person' : 'people'}` : undefined;

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* Top bar: Back, New post, Share */}
      <View style={[styles.topBar, { paddingHorizontal: gutter }]}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={onBack}
          disabled={publishing || !!invalidCaption}
          accessibilityRole="button"
          accessibilityLabel="Back to filters">
          <Ionicons name="chevron-back" size={28} color={TEXT} />
        </TouchableOpacity>
        <View style={styles.titleWrap}>
          <Text style={styles.title}>New post</Text>
        </View>
        <TouchableOpacity
          style={[styles.shareBtn, { minHeight: touchTarget }, publishing ? styles.disabled : null]}
          onPress={() => void onShare()}
          disabled={publishing || !!invalidCaption}
          accessibilityRole="button"
          accessibilityLabel={scheduledAt ? 'Schedule post' : 'Share post'}>
          <Text style={styles.shareText}>
            {publishing ? 'Sharing…' : scheduledAt ? 'Schedule' : 'Share'}
          </Text>
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          style={styles.flex}
          contentContainerStyle={{ paddingBottom: insets.bottom + 24 + keyboardPad, maxWidth: pageMax, width: '100%', alignSelf: 'center' }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
          showsVerticalScrollIndicator={false}>
          {/* Top row: selected photo thumbnail + caption input */}
          <View style={[styles.captionRow, { paddingHorizontal: gutter }]}>
            <View style={styles.thumb}>
              {media?.uri ? (
                <Image
                  source={{ uri: media.uri }}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                  cachePolicy="memory-disk"
                  accessibilityLabel="Selected photo thumbnail"
                />
              ) : (
                <Ionicons name="image-outline" size={28} color="#9A9A9A" />
              )}
            </View>
            <TextInput
              style={styles.captionInput}
              value={caption}
              onChangeText={(value) => setCaption(limitTextEdit(caption, value, CAPTION_LIMIT))}
              placeholder="Write a caption..."
              placeholderTextColor="#9A9A9A"
              multiline
              textAlignVertical="top"
              accessibilityLabel="Write a caption"
            />
            {invalidCaption ? <Text accessibilityLiveRegion="polite">{invalidCaption}</Text> : null}
          </View>

          {/* Main rows */}
          <View style={styles.rows}>
            <Row
              icon="person-outline"
              label="Tag people"
              value={tagValue}
              onPress={() => open('/create/tag-people')}
            />
            <Row
              icon="location-outline"
              label="Add location"
              value={locationValue}
              onClear={location ? clearLocation : undefined}
              onPress={() => open('/create/add-location')}
            />
            <Row
              icon="musical-notes-outline"
              label="Add music"
              value={musicValue}
              onPress={() => open('/create/add-music')}
            />
            <View style={styles.row}>
              <Ionicons name="logo-facebook" size={24} color={TEXT} />
              <Text style={styles.rowLabel}>Also share to Facebook</Text>
              <Switch
                value={shareTo.facebook}
                onValueChange={(value) => setShareTo('facebook', value)}
                trackColor={{ false: '#E0E0E0', true: BLUE }}
                thumbColor={WHITE}
                ios_backgroundColor="#E0E0E0"
                accessibilityLabel="Also share to Facebook"
              />
            </View>
            <Row
              icon="notifications-outline"
              label="Add reminder"
              value={reminder ? `Reminder - ${reminder}` : undefined}
              onPress={() => open('/create/add-reminder')}
            />
            <Row
              icon="sparkles-outline"
              label="Add AI label"
              value={aiLabelYes === null ? undefined : `AI Label - ${aiLabelYes ? 'Yes' : 'No'}`}
              onPress={() => open('/create/add-ai-label')}
            />
          </View>

          <View style={styles.sectionGap} />

          {/* Bottom rows */}
          <View style={styles.rows}>
            <Row
              icon="people-outline"
              label="Audience"
              value={audienceLabel}
              onPress={() => open('/create/audience')}
            />
            <Row
              icon="settings-outline"
              label="Advanced settings"
              onPress={() => open('/create/advanced-settings')}
              last
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Posting overlay */}
      <Modal visible={publishing} transparent animationType="fade" statusBarTranslucent>
        <View style={styles.postingBackdrop}>
          <View style={styles.postingCard}>
            <ActivityIndicator color={BLUE} />
            <Text style={styles.postingTitle}>Posting...</Text>
            <Text style={styles.postingSub}>{postingLabel}</Text>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function Row({
  icon,
  label,
  value,
  onPress,
  onClear,
  last,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value?: string;
  onPress: () => void;
  onClear?: () => void;
  last?: boolean;
}) {
  return (
    <Pressable
      style={[styles.row, last ? styles.rowLast : null]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={value ? `${label}, ${value}` : label}>
      <Ionicons name={icon} size={24} color={TEXT} />
      <Text style={styles.rowLabel} numberOfLines={1}>
        {label}
      </Text>
      {value ? (
        <Text style={[styles.rowValue, onClear ? { flexShrink: 1 } : null]} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      {value && onClear ? (
        <Pressable
          onPress={onClear}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={`Remove ${label}`}
          style={{ minWidth: 32, minHeight: 32, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="close-circle" size={20} color={MUTED} />
        </Pressable>
      ) : null}
      <Ionicons name="chevron-forward" size={20} color={MUTED} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: WHITE,
  },
  flex: {
    flex: 1,
  },
  topBar: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: LINE,
  },
  backBtn: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    color: TEXT,
    fontSize: 18,
    fontFamily: fonts2026.sansBold,
  },
  shareBtn: {
    minWidth: 76,
    height: 44,
    borderRadius: 10,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    marginRight: 4,
  },
  shareText: {
    color: WHITE,
    fontSize: 15,
    fontFamily: fonts2026.sansSemiBold,
  },
  disabled: {
    opacity: 0.5,
  },
  captionRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: LINE,
  },
  thumb: {
    width: 76,
    height: 76,
    borderRadius: 8,
    backgroundColor: THUMB,
    alignItems: 'center',
    justifyContent: 'center',
  },
  captionInput: {
    flex: 1,
    minHeight: 76,
    fontSize: 16,
    color: TEXT,
    fontFamily: fonts2026.sans,
    paddingTop: 4,
    padding: 0,
  },
  rows: {
    backgroundColor: WHITE,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 56,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: LINE,
  },
  rowLast: {
    borderBottomWidth: 0,
  },
  rowLabel: {
    flex: 1,
    color: TEXT,
    fontSize: 17,
    fontFamily: fonts2026.sans,
  },
  rowValue: {
    color: MUTED,
    fontSize: 15,
    fontFamily: fonts2026.sans,
    maxWidth: 140,
  },
  sectionGap: {
    height: 8,
    backgroundColor: '#F2F2F2',
  },
  sheetRoot: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheetBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
  },
  sheetPanel: {
    backgroundColor: WHITE,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 28,
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#D0D0D0',
    marginBottom: 10,
  },
  sheetTitle: {
    color: TEXT,
    fontSize: 17,
    fontFamily: fonts2026.sansBold,
    marginBottom: 6,
  },
  sheetRow: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: LINE,
  },
  sheetRowText: {
    color: TEXT,
    fontSize: 16,
    fontFamily: fonts2026.sans,
  },
  sheetRowTextActive: {
    fontFamily: fonts2026.sansSemiBold,
  },
  postingBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  postingCard: {
    minWidth: 180,
    borderRadius: 16,
    backgroundColor: WHITE,
    paddingHorizontal: 24,
    paddingVertical: 22,
    alignItems: 'center',
    gap: 8,
  },
  postingTitle: {
    color: TEXT,
    fontSize: 17,
    fontFamily: fonts2026.sansBold,
  },
  postingSub: {
    color: MUTED,
    fontSize: 13,
    fontFamily: fonts2026.sans,
  },
});
