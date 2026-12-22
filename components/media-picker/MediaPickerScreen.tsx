/**
 * MediaPickerScreen — the one layout Story, Reel and Post share.
 *
 *   ┌──────────────────────────────────┐
 *   │ [X]      Add to Story      [Next] │  50px
 *   ├──────────────────────────────────┤
 *   │      LARGE PREVIEW  9:16 / 1:1   │  ~50% of the screen
 *   │   [Crop] [Filter] [Mute] [Trim]  │
 *   ├──────────────────────────────────┤
 *   │  [Gallery] [Camera] [Boomerang]  │  40px
 *   ├──────────────────────────────────┤
 *   │ [Recents ▼]      [Select multi]  │  44px
 *   ├──────────────────────────────────┤
 *   │ GRID 4 (Story/Reel) or 3 (Post)  │  the rest, scrolls
 *   ├──────────────────────────────────┤
 *   │ [Your Story] [Close Friends] …   │  bottom bar
 *   └──────────────────────────────────┘
 *
 * Why: the preview is big so the photo/video is checked before posting; the
 * grid is small thumbs so the user picks fast without leaving the page; the
 * tabs change the source (gallery / camera) in place; the albums row filters
 * without a new screen; Next stays disabled until one item is picked, so an
 * empty post can never be sent.
 *
 * Story has Your Story / Close Friends / Send to… for a quick publish. Reel has
 * the clip timeline, length chips, speed and templates. Post has the ratio
 * toggle and the carousel counter.
 */
import { Ionicons } from '@expo/vector-icons';
import { useCreateFlowBrightness } from '@/lib/createFlowBrightness';
import { PickerBrightnessSlider } from '@/components/PickerBrightnessSlider';
import * as MediaLibrary from 'expo-media-library';
import { useIsFocused } from '@react-navigation/native';
import { LimitedGalleryAccess } from '@/src/components/LimitedGalleryAccess';
import { getGalleryAssets } from '@/src/lib/galleryLibrary';
import * as ImagePicker from 'expo-image-picker';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Alert,
  Image,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AlbumSheet } from '@/components/AlbumSheet';
import { CropEditor } from '@/components/CropEditor';
import { MediaGrid } from '@/components/MediaGrid';
import { MediaPreview } from '@/components/MediaPreview';
import { TrimSlider } from '@/components/TrimSlider';
import { PickerCamera } from '@/components/media-picker/PickerCamera';
import { ReelPicker } from '@/components/media-picker/ReelPicker';
import { PrimaryButton, Sheet } from '@/components/profile/ui';
import {
  PICKER_CONFIG,
  PICKER_TEMPLATES,
  REEL_LENGTHS,
  TAB_LABELS,
  formatDuration,
  type PickerAlbum,
  type PickerAsset,
  type PickerKind,
  type PickerSelection,
} from '@/lib/mediaPickerData';
import { PICKER_BLUE, PICKER_LAYOUT, PICKER_TOKENS } from '@/lib/mediaPickerTheme';
import { Image as GalleryImage } from 'expo-image';
import { useTheme } from '@/lib/theme';
import { toPickedMedia, validateMedia } from '@/lib/uploads';
import { useLayout } from '@/lib/layout';
import { useCreateStore } from '@/store/createStore';
import { useMediaPickerStore } from '@/store/mediaPickerStore';
import { clearResumeSection, getResumeSection, hydrateResumeState } from '@/lib/resumeState';
import { useStoryStore } from '@/store/storyStore';
import { go, goBack } from '@/utils/navigation';
import { clearReelDraft, updateReelDraft } from '@/src/navigation/reelDraft';
import { editorHrefFor } from '@/utils/mediaPickerDeepLink';
import { openCreatePostEditor, openCreateStoryFlow } from '@/src/navigation/createFlow';
import type { MediaAsset } from '@/src/types/create';

type Props = { kind: PickerKind };

/** Items per library page. Hidden photos continue on the next page. */
const PAGE_SIZE = 120;

function openSelectedPhotos(assets: PickerAsset[]) {
  openCreatePostEditor(assets.map((asset) => ({
    id: asset.id, uri: asset.uri, type: 'photo', width: asset.width, height: asset.height,
    duration: 0, filename: asset.fileName, creationTime: asset.creationTime,
  })));
}

/** Maps an expo-media-library asset to the type the picker uses. */
function toAsset(asset: MediaLibrary.Asset): PickerAsset {
  return {
    id: asset.id,
    uri: asset.uri,
    fileName: asset.filename,
    type: asset.mediaType === 'video' ? 'video' : 'image',
    width: asset.width,
    height: asset.height,
    duration: asset.mediaType === 'video' ? asset.duration : 0,
    albumId: asset.albumId,
    creationTime: asset.creationTime,
  };
}

export function MediaPickerScreen({ kind }: Props) {
  useCreateFlowBrightness();
  const focused = useIsFocused();
  const config = PICKER_CONFIG[kind];
  const theme = useTheme();
  const isPost = kind === 'post';
  const tokens = isPost ? {
    ...PICKER_TOKENS.post,
    background: theme.background,
    bar: theme.background,
    text: theme.text,
    muted: theme.textMuted,
    tabInactive: theme.textMuted,
    border: theme.border,
    surface: theme.surface,
    dark: theme.background === theme.palette.dark.background,
  } : PICKER_TOKENS[kind];
  const { mediaWidth: contentWidth, height, tablet } = useLayout();
  const insets = useSafeAreaInsets();

  /* ------------------------------ Store state ----------------------------- */
  const tab = useMediaPickerStore((state) => state.tab);
  const setTab = useMediaPickerStore((state) => state.setTab);
  const albums = useMediaPickerStore((state) => state.albums);
  const setAlbums = useMediaPickerStore((state) => state.setAlbums);
  const currentAlbum = useMediaPickerStore((state) => state.currentAlbum);
  const selectedAlbumId = useMediaPickerStore((state) => state.selectedAlbumId);
  const setAlbum = useMediaPickerStore((state) => state.setAlbum);
  const selected = useMediaPickerStore((state) => state.selected);
  const previewIndex = useMediaPickerStore((state) => state.previewIndex);
  const setSelected = useMediaPickerStore((state) => state.setSelected);
  const selectionError = useMediaPickerStore((state) => state.error);
  const setPreviewIndex = useMediaPickerStore((state) => state.setPreviewIndex);
  const multiSelect = useMediaPickerStore((state) => state.multiSelect);
  const setMultiSelect = useMediaPickerStore((state) => state.setMultiSelect);
  const toggleSelect = useMediaPickerStore((state) => state.toggleSelect);
  const remove = useMediaPickerStore((state) => state.remove);
  const reorder = useMediaPickerStore((state) => state.reorder);
  const clear = useMediaPickerStore((state) => state.clear);
  const configure = useMediaPickerStore((state) => state.configure);
  const updateEdit = useMediaPickerStore((state) => state.updateEdit);
  const replaceUri = useMediaPickerStore((state) => state.replaceUri);
  const addCaptured = useMediaPickerStore((state) => state.addCaptured);
  const length = useMediaPickerStore((state) => state.length);
  const setLength = useMediaPickerStore((state) => state.setLength);

  /* ------------------------------- Local state ---------------------------- */
  const [rawAssets, setRawAssets] = useState<PickerAsset[]>([]);
  // The library arrives a page at a time; the grid asks for the next page near
  // its end, so an older photo is never missing from the picker.
  const [endCursor, setEndCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [albumSheet, setAlbumSheet] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [trimId, setTrimId] = useState<string | null>(null);
  const [cropId, setCropId] = useState<string | null>(null);
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  // A video from a pick that also has photos waits here: the banner under the
  // album row opens it in the reel editor. The photos stay in this post.
  const [reelVideo, setReelVideo] = useState<PickerAsset | null>(null);
  // Only photos and videos are requested. Asking for audio on Android 14+
  // makes "selected photos" access look like a denial.
  const [permission, requestPermission, getPermission] = MediaLibrary.usePermissions({
    granularPermissions: ['photo', 'video'],
  });
  const [permissionError, setPermissionError] = useState<string | null>(null);

  // Prepare the store for this mode (a mode change starts clean).
  useEffect(() => {
    configure(kind, { maxSelect: config.maxSelect, maxSeconds: config.maxSeconds });
  }, [kind, config.maxSelect, config.maxSeconds, configure]);

  // A crop sheet that was open before process death reopens on the same item.
  useEffect(() => {
    if (cropId) return;
    let alive = true;
    void hydrateResumeState().then(() => {
      if (!alive) return;
      const saved = getResumeSection('crop');
      if (!saved?.uri) return;
      const match = useMediaPickerStore.getState().selected.find((item) => item.uri === saved.uri);
      if (match) setCropId(match.id);
    }).catch(() => {});
    return () => { alive = false; };
  }, [cropId, selected]);

  /* ------------------------------- Library -------------------------------- */
  const loadAlbums = useCallback(
    async (cover?: string) => {
      if (Platform.OS === 'web') {
        setAlbums([{ id: 'recents', title: 'Selected files', count: 0 }]);
        return;
      }
      try {
        const list = await MediaLibrary.getAlbumsAsync({ includeSmartAlbums: true });
        const rows: PickerAlbum[] = [
          { id: 'recents', title: 'Recents', count: 0, cover },
          ...list.map((album) => ({ id: album.id, title: album.title, count: album.assetCount ?? 0 })),
        ];
        setAlbums(rows);
      } catch {
        setAlbums([{ id: 'recents', title: 'Recents', count: 0, cover }]);
      }
    },
    [setAlbums]
  );

  const loadLibrary = useCallback(async () => {
    if (Platform.OS === 'web') {
      // Browser media is available only after the user opens the file chooser.
      void loadAlbums();
      return;
    }

    setLoading(true);
    setHasMore(false);
    setEndCursor(null);
    try {
      const page = await getGalleryAssets({
        first: PAGE_SIZE,
        mediaType: ['photo', 'video'],
        ...(selectedAlbumId && selectedAlbumId !== 'recents' ? { album: selectedAlbumId } : {}),
      });
      const list = page.assets.map(toAsset);
      setRawAssets(list);
      setEndCursor(page.endCursor ?? null);
      setHasMore(Boolean(page.hasNextPage && page.endCursor));
      void loadAlbums(list[0]?.thumbnail ?? list[0]?.uri);
    } catch (cause) {
      // A full disk is a different problem from a denied permission.
      const message = cause instanceof Error ? cause.message : '';
      if (/storage|space|disk/i.test(message)) {
        Alert.alert('Storage is full', 'Free some space on your phone, then try again.');
      } else {
        setRawAssets([]);
        setAlbums([{ id: 'recents', title: 'Recents', count: 0 }]);
        setError('Could not read your photos. Try again.');
      }
    } finally {
      setLoading(false);
    }
  }, [selectedAlbumId, loadAlbums, setAlbums]);

  /** The next page of the same album; a scroll near the end calls this. */
  const loadMore = useCallback(async () => {
    if (Platform.OS === 'web' || !hasMore || !endCursor || loading || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await getGalleryAssets({
        first: PAGE_SIZE,
        after: endCursor,
        mediaType: ['photo', 'video'],
        ...(selectedAlbumId && selectedAlbumId !== 'recents' ? { album: selectedAlbumId } : {}),
      });
      setRawAssets((previous) => {
        const seen = new Set(previous.map((item) => item.id));
        return [...previous, ...page.assets.map(toAsset).filter((item) => !seen.has(item.id))];
      });
      const next = page.endCursor ?? null;
      setEndCursor(next);
      // A page that repeats the cursor is the last one; stop asking.
      setHasMore(Boolean(page.hasNextPage && next && next !== endCursor));
    } catch {
      setHasMore(false);
    } finally {
      setLoadingMore(false);
    }
  }, [endCursor, hasMore, loading, loadingMore, selectedAlbumId]);

  // Ask for access once, then load. A granted permission skips the prompt.
  useEffect(() => {
    if (!focused) return;
    let alive = true;
    void (async () => {
      if (Platform.OS === 'web') {
        await loadLibrary();
        return;
      }
      try {
        const current = await getPermission();
        const status = current.granted || !current.canAskAgain ? current : await requestPermission();
        if (!alive) return;
        setPermissionError(null);
        if (status?.granted) await loadLibrary();
      } catch (cause) {
        // A failed permission check must be shown, never read as an empty gallery.
        if (!alive) return;
        const detail = cause instanceof Error ? cause.message : '';
        setPermissionError(detail || 'Esogram could not check your photo access.');
      }
    })();
    return () => {
      alive = false;
    };
  }, [focused, permission?.granted, getPermission, requestPermission, loadLibrary]);

  const refreshAccess = useCallback(() => {
    void getPermission().then((status) => {
      if (status.granted) void loadLibrary();
    }).catch(() => {});
  }, [getPermission, loadLibrary]);
  // Keep the loaded gallery on a quick return. Reload only after a long pause,
  // once, on a short timer, and never while the app is not active.
  useEffect(() => {
    if (!focused || Platform.OS === 'web') return;
    let backgroundedAt = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') {
        if (!backgroundedAt) backgroundedAt = Date.now();
        if (timer) { clearTimeout(timer); timer = null; }
        return;
      }
      const away = backgroundedAt ? Date.now() - backgroundedAt : 0;
      backgroundedAt = 0;
      if (away < 30000) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        if (AppState.currentState === 'active') refreshAccess();
      }, 450);
    });
    return () => {
      subscription.remove();
      if (timer) clearTimeout(timer);
    };
  }, [focused, refreshAccess]);
  const limitedAccess = permission?.accessPrivileges === 'limited'
    ? <LimitedGalleryAccess onChange={refreshAccess} color={tokens.text} /> : null;

  /** Permission screen button: ask again and show any failure. */
  const askForPermission = async () => {
    setPermissionError(null);
    try {
      await requestPermission();
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : '';
      setPermissionError(detail || 'Esogram could not check your photo access.');
    }
  };

  /* ------------------------------- Derived -------------------------------- */
  const assets = useMemo(() => {
    // Post, Reel and Story all show both photos and videos. The selection then
    // decides the right editor: photos with a video become a mixed slideshow,
    // videos alone open Reels, and a photo never opens the Reel editor.
    if (tab === 'photo') return rawAssets.filter((item) => item.type === 'image');
    if (tab === 'video' || tab === 'boomerang') return rawAssets.filter((item) => item.type === 'video');
    return rawAssets;
  }, [rawAssets, tab]);

  const preview = selected[previewIndex] ?? null;
  const firstPhoto = assets.find((asset) => asset.type === 'image' && asset.uri);
  const galleryPhoto = preview ? (preview.type === 'image' ? preview : undefined) : firstPhoto;
  const trimTarget = selected.find((item) => item.id === trimId) ?? null;
  const cropTarget = selected.find((item) => item.id === cropId) ?? null;
  const limit = kind === 'reel' ? length : config.maxSeconds;
  const galleryUri = rawAssets.find((item) => item.type === 'image')?.thumbnail ?? rawAssets[0]?.uri ?? null;
  const totalSeconds = selected.reduce(
    (sum, item) => sum + (item.type === 'video' ? item.edit.trimEnd - item.edit.trimStart || item.duration : item.edit.photoDuration),
    0
  );

  // A wide browser window keeps a phone-width column, like every other screen.

  /*
   * The preview takes the top of the screen and the grid keeps the rest.
   * Story and Reel: 55% of the window, so the 9:16 box is as tall as possible.
   * Post: 62%, so a 1:1 or 4:5 box fills the width on a phone.
   */
  // Phone: preview 65%, grid 35%. Tablet: preview 70%, centred at 600.
  const previewHeight = Math.round(
    Math.min(height * (isPost ? 0.52 : tablet ? 0.7 : 0.65), contentWidth)
  );

  /* ------------------------------- Actions -------------------------------- */
  const openSettings = () => {
    void Linking.openSettings().catch(() => setError('Open Settings from your phone to allow access.'));
  };

  const chooseStoryFile = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], quality: 1 });
      if (result.canceled || !result.assets[0]) return;
      const picked = result.assets[0];
      const media = toPickedMedia(picked, picked.type === 'video' ? 'video' : 'image');
      const asset: PickerAsset = {
        id: `web-story-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        uri: picked.uri,
        type: picked.type === 'video' ? 'video' : 'image',
        width: picked.width,
        height: picked.height,
        duration: (media.durationMs ?? 0) / 1000,
      };
      setRawAssets((previous) => [asset, ...previous]);
      onSelect(asset);
    } catch {
      setError('Could not open your files. Try again.');
    }
  };

  /**
   * A video picked in the Photo flow is a Reel: the reel editor opens, so the
   * clip lands on the reels grid and never on the photos grid. `keepSelection`
   * leaves the photos already picked for the post in place.
   */
  const sendVideoToReel = (asset: PickerAsset, keepSelection = false) => {
    const seconds = Math.max(1, Math.round(asset.duration));
    const create = useCreateStore.getState();
    create.setMedia([
      {
        uri: asset.uri,
        type: 'video',
        width: asset.width,
        height: asset.height,
        fileName: asset.fileName,
        mimeType: asset.mimeType,
        fileSize: asset.fileSize ?? null,
        thumbnail: asset.thumbnail,
        duration: seconds,
      },
    ]);
    create.setKind('reel');
    clearReelDraft();
    updateReelDraft({ video: asset.uri, duration: seconds });
    if (!keepSelection) clear();
    setReelVideo(null);
    setError(null);
    go(editorHrefFor('reel', asset.id, { seconds }));
  };

  const choosePostFiles = async () => {
    // The browser has no Recents API. Its file chooser is the real library.
    const multiple = Platform.OS === 'web' || multiSelect;
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images', 'videos'],
        allowsMultipleSelection: multiple,
        selectionLimit: multiple ? config.maxSelect : 1,
        orderedSelection: multiple,
        quality: 1,
      });
      if (result.canceled) return;
      // Browser files: photos and videos can be selected together. Videos alone
      // open Reels; photos with one or more videos become a mixed slideshow.
      const files = result.assets.map((asset) => toPickedMedia(asset, asset.type === 'video' ? 'video' : 'image'));
      const invalid = files.map(validateMedia).find(Boolean);
      if (invalid) {
        setError(invalid === 'tooLong' ? 'Choose videos that are 60 seconds or shorter.'
          : invalid === 'tooLarge' ? 'Choose photos under 8 MB and videos under 60 MB.'
          : 'One of these files is not a supported photo or video.');
        return;
      }
      if (files.length > config.maxSelect) {
        setError(`Choose up to ${config.maxSelect} photos or videos.`);
        return;
      }
      const imported = files.map(({ uri, kind: type, width, height, durationMs, fileName, mimeType, fileSize }) => ({
        id: uri, uri, type, width, height, duration: (durationMs ?? 0) / 1000, fileName, mimeType, fileSize,
      }));
      setRawAssets((previous) => [...imported, ...previous.filter((asset) => !imported.some((item) => item.id === asset.id))]);
      if (kind === 'reel' && imported.length === 1 && imported[0].type === 'image') {
        openSelectedPhotos(imported);
        return;
      }
      const onlyVideo = imported.length > 0 && imported.every((item) => item.type === 'video');
      setMultiSelect(multiple && !onlyVideo);
      if (onlyVideo && !multiSelect) sendVideoToReel(imported[0]);
      else setSelected(imported);
      setError(null);
    } catch {
      setError('Could not open your photos and videos. Try again.');
    }
  };

  const toStoryAsset = (item: PickerAsset): MediaAsset => {
    const video = item.type === 'video';
    return {
      id: item.id,
      uri: item.uri,
      type: video ? 'video' : 'photo',
      width: item.width || 1080,
      height: item.height || 1920,
      duration: video ? Math.max(1, item.duration || 15) : 0,
      filename: item.fileName,
      creationTime: item.creationTime ?? Date.now(),
    };
  };

  /** Preserve the preview edits when a Post contains both media types. */
  const toMixedPostAsset = (item: PickerSelection): MediaAsset => {
    const isVideo = item.type === 'video';
    const filters = ['Clarendon', 'Juno', 'Lark', 'Moon', 'Gingham', 'Valencia'] as const;
    const filter = filters.find((name) => name === item.edit.filter);
    return {
      ...toStoryAsset(item),
      initialPhotoRatio: isVideo ? undefined : item.edit.cropRatio,
      initialFilter: filter,
      initialMuted: isVideo && item.edit.muted,
      initialSpeed: isVideo ? item.edit.speed : undefined,
      trim: isVideo && item.edit.trimEnd > item.edit.trimStart
        ? { start: item.edit.trimStart, end: item.edit.trimEnd } : undefined,
    };
  };

  const onSelect = (asset: PickerAsset) => {
    if (kind === 'story' && !multiSelect) {
      openCreateStoryFlow([toStoryAsset(asset)]);
      return;
    }
    toggleSelect(asset);
    setError(null);
    if (templateId) {
      // A template fills its slots in order; the last slot closes the template.
      const template = PICKER_TEMPLATES.find((item) => item.id === templateId);
      if (template && selected.length + 1 >= template.slots) setTemplateId(null);
    }
  };

  const onTooLong = (asset: PickerAsset) => {
    if (isPost) {
      setError(`Choose a video that is ${limit} seconds or shorter.`);
      return;
    }
    Alert.alert(
      'Video is too long',
      `A ${kind === 'reel' ? 'reel' : kind === 'story' ? 'story' : 'post'} video must be under ${limit}s.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Trim now',
          onPress: () => {
            const index = toggleSelect(asset);
            if (index >= 0) {
              updateEdit(asset.id, {
                trimEnd: Math.min(asset.duration, limit),
                trimStart: 0,
              });
              setTrimId(asset.id);
            }
          },
        },
      ]
    );
  };

  /** Header Next: hand the pick to the editor with the media id attached. */
  const next = (picked?: PickerSelection[]) => {
    const chosen = picked ?? selected;
    if (!chosen.length) {
      setError('Pick a photo or a video to continue.');
      return;
    }
    const hasVideo = chosen.some((item) => item.type === 'video');
    const hasPhoto = chosen.some((item) => item.type === 'image');
    // Photos with a video are a slideshow post. A video alone is a Reel. A
    // photo picked in the Reel flow switches to Post, never to Reels.
    const targetKind: PickerKind = kind === 'story'
      ? 'story'
      : kind === 'reel' && hasPhoto
        ? 'post'
        : kind === 'post' && hasVideo && !hasPhoto
          ? 'reel'
          : kind;
    const targetIsPost = targetKind === 'post';
    if (targetIsPost) {
      openCreatePostEditor(chosen.map(toMixedPostAsset));
      return;
    }
    const primary = targetIsPost ? chosen[0] : (chosen[previewIndex] ?? chosen[0]);

    // The editors read createStore; the picker also passes mediaId in the URL.
    const create = useCreateStore.getState();
    const nextMedia = chosen.map((item) => ({
        uri: item.uri,
        type: item.type,
        width: item.width,
        height: item.height,
        fileName: item.fileName,
        mimeType: item.mimeType,
        fileSize: item.fileSize,
        thumbnail: item.thumbnail,
        cropRatio: targetIsPost && item.type === 'image' && item.edit.cropRatio !== 'original'
          ? ({ '1:1': 1, '4:5': 4 / 5, '9:16': 9 / 16 }[item.edit.cropRatio]) : undefined,
        duration:
          item.type === 'video'
            ? targetIsPost ? item.duration : Math.max(1, Math.round(item.edit.trimEnd - item.edit.trimStart || item.duration))
            : undefined,
      }));
    create.setMedia(nextMedia);
    create.setKind(targetKind);
    setReelVideo(null);

    if (targetKind === 'story') {
      openCreateStoryFlow(chosen.map((item) => toStoryAsset(item)));
      return;
    }

    if (targetKind === 'reel') {
      clearReelDraft();
      updateReelDraft({ video: nextMedia[0].uri, duration: nextMedia[0].duration ?? 15 });
    }
    go(editorHrefFor(targetKind, primary.id, targetKind === 'reel' ? { seconds: Math.round(totalSeconds), templateId: templateId ?? '' } : {}));
  };

  /** A tap picks media. A video alone goes to Reels; a photo in Reel goes to Post. */
  const pickPost = (asset: PickerAsset) => {
    if (isPost && asset.type === 'video' && !multiSelect && selected.length === 0) {
      sendVideoToReel(asset);
      return;
    }
    if (kind === 'reel' && asset.type === 'image' && !multiSelect) {
      setError(null);
      openSelectedPhotos([asset]);
      return;
    }
    if (isPost && asset.type === 'video' && multiSelect) {
      toggleSelect(asset);
      setError(null);
      return;
    }
    if (multiSelect) {
      toggleSelect(asset);
      setError(null);
      return;
    }
    setError(null);
    toggleSelect(asset);
    // Read the store back: the local `selected` is the render before this tap.
    next([...useMediaPickerStore.getState().selected]);
  };

  /**
   * Story quick publish: Your Story or Close Friends sends the selection
   * straight to the ring, without the editor. The story is stored locally and
   * the home tray updates on return.
   */
  const quickPublish = async (audience: 'everyone' | 'close_friends') => {
    if (publishing) return;
    if (!selected.length) {
      setError('Pick a photo or a video to add to your story.');
      return;
    }
    setPublishing(true);
    const store = useStoryStore.getState();
    for (const item of selected) {
      const isVideo = item.type === 'video';
      let result: Awaited<ReturnType<typeof store.addStory>>;
      try {
        result = await store.addStory({
          kind: isVideo ? (tab === 'boomerang' ? 'boomerang' : 'video') : 'photo',
          image: item.thumbnail ?? item.uri,
          video: isVideo ? item.uri : undefined,
          durationMs: Math.round(
            (isVideo ? item.edit.trimEnd - item.edit.trimStart || item.duration || 15 : item.edit.photoDuration || 5) * 1000
          ),
          audience,
          filter: item.edit.filter,
        });
      } catch (problem) {
        setPublishing(false);
        setError(problem instanceof Error ? problem.message : 'Could not share your story. Try again.');
        return;
      }
      if (result.status === 'failed') {
        setPublishing(false);
        setError(result.message);
        return;
      }
      remove(item.id);
      if (result.status === 'review') {
        setPublishing(false);
        setError('Your story is under review. Remaining selections are ready to share.');
        return;
      }
    }
    clear();
    setPublishing(false);
    go('/home');
  };

  const pickAlbum = (album: PickerAlbum) => {
    setAlbum(album.id === 'recents' ? null : album.id, album.title);
    setAlbumSheet(false);
  };

  /* -------------------------------- Header -------------------------------- */
  const header = (
    <View style={[styles.header, { height: PICKER_LAYOUT.header, backgroundColor: tokens.bar }]}>
      <Pressable
        onPress={() => goBack('/home')}
        style={styles.headerSide}
        accessibilityRole="button"
        accessibilityLabel="Close picker">
        <Ionicons name="close" size={26} color={tokens.text} />
      </Pressable>
      <Text style={[styles.headerTitle, { color: tokens.text }]} numberOfLines={1}>
        {kind === 'story' ? 'Add to story' : config.title}
      </Text>
      {kind === 'story' && !selected.length ? (
        <Pressable onPress={() => go('/story/privacy-settings')} style={[styles.headerSide, styles.headerRight]}
          accessibilityRole="button" accessibilityLabel="Story settings">
          <Ionicons name="settings-outline" size={23} color={tokens.text} />
        </Pressable>
      ) : (
      <Pressable
        onPress={() => next()}
        disabled={!selected.length}
        style={[styles.headerSide, styles.headerRight]}
        accessibilityRole="button"
        accessibilityLabel={selected.length ? `Next, ${selected.length} selected` : 'Next, pick media first'}>
        <Text style={[styles.next, { color: selected.length ? PICKER_BLUE : tokens.muted }]}>
          {selected.length > 1 ? `Next (${selected.length})` : 'Next'}
        </Text>
      </Pressable>
      )}
    </View>
  );

  /* --------------------------------- Tabs --------------------------------- */
  const tabs = (
    <View style={[styles.tabs, { borderColor: tokens.border, backgroundColor: tokens.bar }]}>
      {config.tabs.map((item) => {
        const active = tab === item;
        return (
          <Pressable
            key={item}
            onPress={() => {
              setTab(item);
              setError(null);
              if (item !== 'boomerang') setTemplateId(null);
            }}
            style={styles.tab}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}>
            <Text style={[styles.tabText, { color: active ? tokens.text : tokens.tabInactive }]}>
              {TAB_LABELS[item]}
            </Text>
            {active ? <View style={styles.tabUnderline} /> : null}
          </Pressable>
        );
      })}
    </View>
  );

  /* ------------------------------ Albums row ------------------------------ */
  const albumsRow = (
    <View style={[styles.albumsRow, isPost && { flex: 1, borderBottomWidth: 0 }, { backgroundColor: tokens.bar, borderColor: tokens.border }]}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.albumsScroll}>
        <Pressable
          onPress={() => isPost && Platform.OS === 'web' ? void choosePostFiles() : setAlbumSheet(true)}
          style={styles.albumButton}
          accessibilityRole="button"
          accessibilityLabel={isPost && Platform.OS === 'web' ? 'Choose photos or videos' : `Album: ${currentAlbum}. Change album`}>
          <Text style={[styles.albumText, { color: tokens.text }]} numberOfLines={1}>
            {currentAlbum}
          </Text>
          <Ionicons name="chevron-down" size={14} color={tokens.text} />
        </Pressable>

        {/* Reel length chips filter clips by duration. */}
        {kind === 'reel'
          ? REEL_LENGTHS.map((value) => (
              <Pressable
                key={value}
                onPress={() => setLength(value)}
                style={[styles.lengthChip, length === value ? styles.lengthChipActive : null]}
                accessibilityRole="button"
                accessibilityState={{ selected: length === value }}>
                <Text style={[styles.lengthText, length === value ? styles.lengthTextActive : null]}>
                  {value}s
                </Text>
              </Pressable>
            ))
          : null}
      </ScrollView>

      <Pressable
        onPress={() => setMultiSelect(!multiSelect)}
        style={styles.multiButton}
        accessibilityRole="switch"
        accessibilityLabel="Select multiple"
        accessibilityState={{ checked: multiSelect }}>
        <Ionicons
          name={multiSelect ? 'checkbox' : 'square-outline'}
          size={18}
          color={multiSelect ? PICKER_BLUE : tokens.muted}
        />
        <Text style={[styles.multiText, { color: multiSelect ? PICKER_BLUE : tokens.muted }]}>Select</Text>
      </Pressable>
    </View>
  );

  /* -------------------------------- Timeline ------------------------------ */
  const timeline =
    kind === 'reel' && selected.length > 1 ? (
      <View style={styles.timeline}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.timelineScroll}>
          {selected.map((item, index) => (
            <View
              key={item.id}
              style={[
                styles.clip,
                { borderColor: index === previewIndex ? PICKER_BLUE : 'transparent' },
              ]}>
              <Pressable onPress={() => setPreviewIndex(index)} accessibilityRole="button" accessibilityLabel={`Clip ${index + 1}`}>
                <Image source={{ uri: item.thumbnail ?? item.uri }} style={styles.clipImage} />
                <View style={styles.clipOrder}>
                  <Text style={styles.clipOrderText}>{index + 1}</Text>
                </View>
              </Pressable>
              <View style={styles.clipTools}>
                <Pressable
                  onPress={() => reorder(index, index - 1)}
                  disabled={index === 0}
                  style={styles.clipTool}
                  accessibilityRole="button"
                  accessibilityLabel="Move clip left">
                  <Ionicons name="chevron-back" size={12} color={index === 0 ? '#555555' : '#FFFFFF'} />
                </Pressable>
                <Pressable
                  onPress={() => reorder(index, index + 1)}
                  disabled={index === selected.length - 1}
                  style={styles.clipTool}
                  accessibilityRole="button"
                  accessibilityLabel="Move clip right">
                  <Ionicons
                    name="chevron-forward"
                    size={12}
                    color={index === selected.length - 1 ? '#555555' : '#FFFFFF'}
                  />
                </Pressable>
                <Pressable
                  onPress={() => remove(item.id)}
                  style={styles.clipTool}
                  accessibilityRole="button"
                  accessibilityLabel="Remove clip">
                  <Ionicons name="close" size={12} color="#FFFFFF" />
                </Pressable>
              </View>
            </View>
          ))}
          <Text style={styles.timelineTotal}>
            Total: {formatDuration(totalSeconds)} / {formatDuration(config.maxSeconds)}
          </Text>
        </ScrollView>
      </View>
    ) : null;

  /* -------------------------------- Bottom bar ---------------------------- */
  const bottomBar =
    kind === 'story' ? (
      <View style={[styles.bottomBar, { backgroundColor: tokens.bar, borderColor: tokens.border, paddingBottom: insets.bottom + 8 }]}>
        <Pressable
          onPress={() => quickPublish('everyone')}
          disabled={!selected.length || publishing}
          style={[styles.quickButton, { backgroundColor: selected.length ? PICKER_BLUE : '#2A2A2A' }]}
          accessibilityRole="button"
          accessibilityLabel="Your Story, publish now">
          <Text style={[styles.quickText, { color: selected.length ? '#FFFFFF' : tokens.muted }]}>Your Story</Text>
        </Pressable>
        <Pressable
          onPress={() => quickPublish('close_friends')}
          disabled={!selected.length || publishing}
          style={[styles.quickButton, styles.quickOutline, { borderColor: tokens.border }]}
          accessibilityRole="button"
          accessibilityLabel="Close Friends, publish now">
          <Text style={[styles.quickText, { color: tokens.text }]}>Close Friends</Text>
        </Pressable>
        <Pressable
          onPress={() => go('/direct/new')}
          disabled={!selected.length}
          style={[styles.quickIcon]}
          accessibilityRole="button"
          accessibilityLabel="Send to a direct message">
          <Ionicons name="paper-plane-outline" size={22} color={selected.length ? tokens.text : tokens.muted} />
        </Pressable>
      </View>
    ) : kind === 'reel' ? (
      <View style={[styles.bottomBar, { backgroundColor: tokens.bar, borderColor: tokens.border, paddingBottom: insets.bottom + 8 }]}>
        <Pressable onPress={() => go('/create/add-music')} style={styles.bottomAction} accessibilityRole="button">
          <Ionicons name="musical-notes-outline" size={20} color={tokens.text} />
          <Text style={[styles.bottomActionText, { color: tokens.text }]}>Add Audio</Text>
        </Pressable>
        <Pressable onPress={() => go('/create/reel/caption?kind=reel&tab=text')} style={styles.bottomAction} accessibilityRole="button">
          <Ionicons name="text-outline" size={20} color={tokens.text} />
          <Text style={[styles.bottomActionText, { color: tokens.text }]}>Add Text</Text>
        </Pressable>
        <PrimaryButton
          label={selected.length > 1 ? `Next (${selected.length})` : 'Next'}
          onPress={next}
          disabled={!selected.length}
          compact
        />
      </View>
    ) : (
      <View style={[styles.bottomBar, { backgroundColor: tokens.bar, borderColor: tokens.border, paddingBottom: insets.bottom + 8 }]}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.bottomHint, { color: tokens.muted }]}>
            {selected.length ? `${selected.length} selected` : 'Pick photos or videos'}
          </Text>
        </View>
        <PrimaryButton
          label={selected.length > 1 ? `Next (${selected.length})` : 'Next'}
          onPress={next}
          disabled={!selected.length}
          compact
        />
      </View>
    );

  /* ------------------------------- Permission ----------------------------- */
  if (Platform.OS !== 'web' && !permission?.granted) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: tokens.background }]} edges={['top']}>
        {header}
        <View style={styles.permission}>
          <Ionicons name="images-outline" size={54} color={tokens.muted} />
          <Text style={[styles.permissionTitle, { color: tokens.text }]}>
            {permissionError ? 'Your photos are not available' : 'Allow access to photos'}
          </Text>
          <Text style={[styles.permissionBody, { color: permissionError ? '#FF6B6B' : tokens.muted }]}>
            {permissionError ?? 'The picker needs your gallery to show photos and videos. You can change this at any time.'}
          </Text>
          <View style={{ height: 12 }} />
          <PrimaryButton
            label={permissionError ? 'Try again' : 'Allow access'}
            onPress={() => void askForPermission()}
          />
          <Pressable onPress={openSettings} style={styles.settingsButton} accessibilityRole="button" accessibilityLabel="Open Settings">
            <Text style={[styles.settingsText, { color: tokens.muted }]}>Open Settings</Text>
          </Pressable>
          {permission && !permission.canAskAgain ? (
            <Text style={[styles.permissionBody, { color: tokens.muted }]}>
              Access was denied. Open Settings to turn it on.
            </Text>
          ) : null}
        </View>
      </SafeAreaView>
    );
  }

  /* ------------------------------- Reel grid ------------------------------ */
  // Reel shares the black gallery with Post, but lists vertical videos with a
  // duration badge, and Select sits in the header.
  if (kind === 'reel' && tab !== 'camera') {
    return (
      <>
        <ReelPicker
          limitedAccess={limitedAccess}
          assets={assets}
          previewPhoto={galleryPhoto}
          selected={selected}
          multiSelect={multiSelect}
          album={currentAlbum}
          error={error ?? selectionError ?? null}
          loading={loading}
          loadingMore={loadingMore}
          onClose={() => goBack('/home')}
          onSettings={() => go('/create/advanced-settings')}
          onAlbum={() => (Platform.OS === 'web' ? void choosePostFiles() : setAlbumSheet(true))}
          onSelect={pickPost}
          onCamera={() => setTab('camera')}
          onFiles={() => void choosePostFiles()}
          onToggleSelect={() => setMultiSelect(!multiSelect)}
          onNext={() => next()}
          onDismissError={() => {
            setError(null);
            useMediaPickerStore.getState().setError(null);
          }}
          onEndReached={() => void loadMore()}
        />
        <AlbumSheet
          visible={albumSheet}
          onClose={() => setAlbumSheet(false)}
          albums={albums}
          selectedAlbumId={selectedAlbumId}
          tokens={tokens}
          onSelect={pickAlbum}
        />
      </>
    );
  }

  /* --------------------------------- Render ------------------------------- */
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: tokens.background }]} edges={['top']}>
      <View style={[styles.column, { width: contentWidth }]}>
      {header}

      <View style={styles.brightnessRow}>
        <PickerBrightnessSlider color={theme.text} />
      </View>

      {tab === 'camera' ? (
        <>
          {limitedAccess}
          {isPost || kind === 'story' ? null : tabs}
          <PickerCamera
            tokens={tokens}
            maxSeconds={config.maxSeconds}
            galleryUri={galleryUri}
            onOpenGallery={() => setTab('gallery')}
            onClose={() => setTab('gallery')}
            onCaptured={(asset) => {
              if (kind === 'reel' && asset.type === 'image') {
                setTab('gallery');
                openSelectedPhotos([asset]);
                return;
              }
              if (kind === 'post' && asset.type === 'video') {
                setTab('gallery');
                sendVideoToReel(asset);
                return;
              }
              if (kind === 'story' && !multiSelect) {
                setTab('gallery');
                onSelect(asset);
                return;
              }
              if (isPost && !multiSelect) setSelected([asset]);
              else addCaptured(asset);
              setTab('gallery');
              setError(null);
            }}
          />
        </>
      ) : tab === 'templates' ? (
        <>
          {tabs}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.templates}>
            {PICKER_TEMPLATES.map((template) => (
              <Pressable
                key={template.id}
                onPress={() => {
                  setTemplateId(template.id);
                  setTab('gallery');
                }}
                style={[styles.template, templateId === template.id ? { borderColor: PICKER_BLUE } : null]}
                accessibilityRole="button"
                accessibilityLabel={`${template.name} template, ${template.slots} clips`}>
                <Image source={{ uri: template.cover }} style={styles.templateCover} />
                <Text style={styles.templateName}>{template.name}</Text>
                <Text style={styles.templateMeta}>
                  {template.slots} clips · {template.seconds}s
                </Text>
              </Pressable>
            ))}
          </ScrollView>
          <View style={styles.templateHint}>
            <Ionicons name="sparkles-outline" size={16} color={tokens.muted} />
            <Text style={[styles.templateHintText, { color: tokens.muted }]}>
              Pick a template, then fill each slot from your gallery.
            </Text>
          </View>
        </>
      ) : (
        <>
          {kind !== 'story' ? <MediaPreview
            kind={kind}
            selection={preview}
            width={contentWidth}
            height={previewHeight}
            tokens={tokens}
            position={selected.length ? previewIndex + 1 : 0}
            total={selected.length}
            onEmptyPress={isPost && Platform.OS === 'web' ? () => void choosePostFiles() : undefined}
            hint={kind === 'post' ? 'Pick photos or videos for your post' : 'Pick a photo or video'}
            onCrop={() => preview && setCropId(preview.id)}
            onFilter={() => preview && setFilterOpen(true)}
            onTrim={() => preview && setTrimId(preview.id)}
            onMute={() => preview && updateEdit(preview.id, { muted: !preview.edit.muted })}
            onBrowse={(direction) => setPreviewIndex(previewIndex + direction)}
            onOpenPreview={() => preview && go(`/create/preview/${encodeURIComponent(preview.id)}`)}
          /> : galleryPhoto ? (
            <Pressable onPress={() => preview ? next() : onSelect(galleryPhoto)} accessibilityRole="button" accessibilityLabel="Use preview photo for Story">
              <GalleryImage source={{ uri: galleryPhoto.uri }} style={{ width: contentWidth, height: previewHeight }} contentFit="cover" />
            </Pressable>
          ) : null}

          {limitedAccess}
          {isPost || kind === 'story' ? null : tabs}

          {Platform.OS === 'web' && kind === 'story' ? (
            <Pressable onPress={() => void chooseStoryFile()} accessibilityRole="button" accessibilityLabel="Choose story photo or video" style={[styles.multiButton, { minHeight: 48 }]}>
              <Ionicons name="folder-open-outline" size={18} color={tokens.text} />
              <Text style={[styles.multiText, { color: tokens.text }]}>Choose photo or video</Text>
            </Pressable>
          ) : null}

          {isPost ? (
            <View style={[styles.postSources, { borderColor: tokens.border }]}>
              {albumsRow}
              <Pressable onPress={() => setTab('camera')} style={styles.sourceIcon} accessibilityRole="button" accessibilityLabel="Open camera">
                <Ionicons name="camera-outline" size={24} color={tokens.text} />
              </Pressable>
              <Pressable onPress={() => go('/create/drafts')} style={styles.sourceIcon} accessibilityRole="button" accessibilityLabel="Drafts">
                <Ionicons name="document-outline" size={22} color={tokens.text} />
              </Pressable>
            </View>
          ) : albumsRow}

          {templateId ? (
            <View style={[styles.templateBanner, { borderColor: tokens.border }]}>
              <Ionicons name="sparkles" size={14} color={PICKER_BLUE} />
              <Text style={[styles.templateBannerText, { color: tokens.text }]} numberOfLines={1}>
                {PICKER_TEMPLATES.find((item) => item.id === templateId)?.name} · slot{' '}
                {Math.min(selected.length + 1, PICKER_TEMPLATES.find((item) => item.id === templateId)?.slots ?? 1)} of{' '}
                {PICKER_TEMPLATES.find((item) => item.id === templateId)?.slots}
              </Text>
              <Pressable onPress={() => setTemplateId(null)} accessibilityRole="button" accessibilityLabel="Clear template">
                <Ionicons name="close" size={16} color={tokens.muted} />
              </Pressable>
            </View>
          ) : null}

          <MediaGrid
            assets={assets}
            columns={kind === 'story' ? 3 : isPost ? 4 : tablet ? 6 : config.columns}
            tileRatio={kind === 'story' ? 9 / 16 : 1}
            cameraAction={kind === 'story' ? () => setTab('camera') : undefined}
            width={contentWidth}
            selectedIds={selected.map((item) => item.id)}
            tokens={tokens}
            maxSeconds={limit}
            emptyLabel={tab === 'video' ? 'No videos yet' : tab === 'photo' ? 'No photos yet' : 'No media yet'}
            onEndReached={() => void loadMore()}
            loadingMore={loadingMore}
            onSelect={onSelect}
            onTooLong={onTooLong}
            onEmptyAction={isPost ? () => void choosePostFiles() : () => setTab('camera')}
            emptyActionLabel={isPost ? 'Choose photos or videos' : undefined}
            showUnselectedOrder={kind === 'reel' || multiSelect}
            trimOnTooLong={!isPost}
            header={timeline}
            footer={
              kind === 'reel' && selected.length ? (
                <Text style={[styles.gridFooter, { color: tokens.muted }]}>
                  Total: {formatDuration(totalSeconds)} / {formatDuration(config.maxSeconds)}
                </Text>
              ) : null
            }
          />

          {loading ? (
            <View style={styles.loading} pointerEvents="none">
              <ActivityIndicator color={tokens.text} />
            </View>
          ) : null}

          {error || selectionError ? (
            <Pressable onPress={() => { setError(null); useMediaPickerStore.getState().setError(null); }} style={styles.errorBar} accessibilityRole="button" accessibilityLabel="Dismiss error">
              <Text style={styles.errorText} numberOfLines={2}>
                {error ?? selectionError}
              </Text>
            </Pressable>
          ) : null}

          {kind !== 'story' || selected.length ? bottomBar : null}
        </>
      )}

      {/* Albums bottom sheet. */}
      <AlbumSheet
        visible={albumSheet}
        onClose={() => setAlbumSheet(false)}
        albums={albums}
        selectedAlbumId={selectedAlbumId}
        tokens={tokens}
        onSelect={pickAlbum}
      />

      {/* Filter sheet. */}
      <Sheet visible={filterOpen} onClose={() => setFilterOpen(false)} title="Filter">
        <View style={styles.filters}>
          {(
            [
              { name: 'Original', tint: 'transparent', opacity: 0 },
              { name: 'Clarendon', tint: '#B9D4FF', opacity: 0.18 },
              { name: 'Juno', tint: '#FFD9A0', opacity: 0.16 },
              { name: 'Lark', tint: '#CFF5D8', opacity: 0.14 },
              { name: 'Moon', tint: '#D8D8D8', opacity: 0.3 },
              { name: 'Gingham', tint: '#FFF2D6', opacity: 0.22 },
              { name: 'Valencia', tint: '#FFC9A3', opacity: 0.2 },
            ] as const
          ).map((filter) => (
            <Pressable
              key={filter.name}
              onPress={() => {
                if (preview) updateEdit(preview.id, { filter: filter.name });
                setFilterOpen(false);
              }}
              style={styles.filterTile}
              accessibilityRole="button"
              accessibilityLabel={filter.name}>
              <View style={styles.filterImage}>
                {preview ? (
                  <Image source={{ uri: preview.thumbnail ?? preview.uri }} style={StyleSheet.absoluteFill} />
                ) : null}
                {filter.opacity > 0 ? (
                  <View
                    style={[StyleSheet.absoluteFill, { backgroundColor: filter.tint, opacity: filter.opacity }]}
                  />
                ) : null}
                {preview?.edit.filter === filter.name ? (
                  <View style={styles.filterCheck}>
                    <Ionicons name="checkmark" size={14} color="#FFFFFF" />
                  </View>
                ) : null}
              </View>
              <Text style={[styles.filterName, { color: tokens.text }]} numberOfLines={1}>
                {filter.name}
              </Text>
            </Pressable>
          ))}
        </View>
      </Sheet>

      {/* Trim sheet: start/end handles, clip length choices for a reel. */}
      <Sheet visible={!!trimTarget} onClose={() => setTrimId(null)} title="Trim">
        {trimTarget ? (
          <View style={{ gap: 14 }}>
            <TrimSlider
              duration={trimTarget.type === 'video' ? trimTarget.duration : trimTarget.edit.photoDuration}
              start={trimTarget.type === 'video' ? trimTarget.edit.trimStart : 0}
              end={trimTarget.type === 'video' ? trimTarget.edit.trimEnd : trimTarget.edit.photoDuration}
              tokens={tokens}
              onChange={(start, end) => updateEdit(trimTarget.id, { trimStart: start, trimEnd: end })}
            />
            {trimTarget.type === 'video' ? (
              <View style={styles.speeds}>
                {REEL_LENGTHS.map((value) => (
                  <Pressable
                    key={value}
                    onPress={() => {
                      setLength(value);
                      updateEdit(trimTarget.id, { trimStart: 0, trimEnd: Math.min(trimTarget.duration, value) });
                    }}
                    style={[styles.speedChip, length === value ? styles.speedChipActive : null]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: length === value }}>
                    <Text style={[styles.speedText, length === value ? styles.speedTextActive : null]}>
                      {value}s
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            {trimTarget.type === 'video' ? (
              <View style={styles.speeds}>
                {[0.3, 0.5, 1, 2].map((speed) => (
                  <Pressable
                    key={speed}
                    onPress={() => updateEdit(trimTarget.id, { speed })}
                    style={[styles.speedChip, trimTarget.edit.speed === speed ? styles.speedChipActive : null]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: trimTarget.edit.speed === speed }}>
                    <Text style={[styles.speedText, trimTarget.edit.speed === speed ? styles.speedTextActive : null]}>
                      {speed}x
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : (
              <Text style={{ color: tokens.muted, fontSize: 13 }}>
                A photo stays on screen for {trimTarget.edit.photoDuration}s.
              </Text>
            )}
            <PrimaryButton label="Done" onPress={() => setTrimId(null)} />
          </View>
        ) : null}
      </Sheet>

      {/* Crop step. */}
      <CropEditor
        visible={!!cropTarget}
        asset={cropTarget}
        exportCrop={!isPost}
        ratio={cropTarget?.edit.cropRatio ?? 'original'}
        tokens={tokens}
        onCancel={() => { clearResumeSection('crop'); setCropId(null); }}
        onDone={(ratio, uri) => {
          if (cropTarget) {
            updateEdit(cropTarget.id, { cropRatio: ratio });
            if (uri && !isPost) replaceUri(cropTarget.id, uri);
          }
          clearResumeSection('crop');
          setCropId(null);
        }}
      />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  brightnessRow: { alignItems: 'center', paddingBottom: 4 },
  postSources: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  sourceIcon: { width: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  screen: { flex: 1, alignItems: 'center' },
  column: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  headerSide: { minWidth: 64, height: 50, alignItems: 'flex-start', justifyContent: 'center', paddingHorizontal: 8 },
  headerRight: { alignItems: 'flex-end' },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700' },
  next: { fontSize: 16, fontWeight: '700' },
  tabs: { flexDirection: 'row', height: PICKER_LAYOUT.tabs, borderBottomWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  tabText: { fontSize: 13, fontWeight: '700' },
  tabUnderline: {
    position: 'absolute',
    bottom: 0,
    left: '22%',
    right: '22%',
    height: 2,
    borderRadius: 1,
    backgroundColor: PICKER_BLUE,
  },
  albumsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: PICKER_LAYOUT.albums,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  albumsScroll: { alignItems: 'center', gap: 8, paddingHorizontal: 12 },
  albumButton: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44 },
  albumText: { fontSize: 16, fontWeight: '700', maxWidth: 150 },
  lengthChip: { minHeight: 28, borderRadius: 14, paddingHorizontal: 10, justifyContent: 'center', borderWidth: 1, borderColor: '#3A3A3A' },
  lengthChipActive: { backgroundColor: '#FFFFFF' },
  lengthText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  lengthTextActive: { color: '#000000' },
  multiButton: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, minHeight: 44 },
  multiText: { fontSize: 12, fontWeight: '700' },
  timeline: { paddingVertical: 8 },
  timelineScroll: { gap: 8, paddingHorizontal: 8, alignItems: 'center' },
  clip: { borderWidth: 2, borderRadius: 8, overflow: 'hidden', backgroundColor: '#121212' },
  clipImage: { width: 56, height: 56 },
  clipOrder: {
    position: 'absolute',
    top: 3,
    left: 3,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: PICKER_BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clipOrderText: { color: '#FFFFFF', fontSize: 9, fontWeight: '700' },
  clipTools: { flexDirection: 'row', justifyContent: 'space-between', backgroundColor: 'rgba(0,0,0,0.6)' },
  clipTool: { width: 18, height: 20, alignItems: 'center', justifyContent: 'center' },
  timelineTotal: { color: '#737373', fontSize: 11, fontWeight: '600', marginLeft: 4 },
  templates: { gap: 10, padding: 12 },
  template: { width: 120, borderRadius: 10, borderWidth: 1, borderColor: '#262626', overflow: 'hidden', backgroundColor: '#121212' },
  templateCover: { width: '100%', height: 160 },
  templateName: { color: '#FFFFFF', fontSize: 13, fontWeight: '700', paddingHorizontal: 8, paddingTop: 6 },
  templateMeta: { color: '#8E8E8E', fontSize: 11, paddingHorizontal: 8, paddingBottom: 8 },
  templateHint: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 16 },
  templateHintText: { fontSize: 13, flex: 1 },
  templateBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  templateBannerText: { flex: 1, fontSize: 12, fontWeight: '600' },
  gridFooter: { fontSize: 12, paddingVertical: 12, textAlign: 'center' },
  loading: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  errorBar: { position: 'absolute', left: 12, right: 12, bottom: 84, backgroundColor: 'rgba(255,48,64,0.92)', borderRadius: 8, padding: 10 },
  errorText: { color: '#FFFFFF', fontSize: 12, textAlign: 'center' },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  quickButton: { flex: 1, minHeight: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  quickOutline: { borderWidth: 1, backgroundColor: 'transparent' },
  quickText: { fontSize: 13, fontWeight: '700' },
  quickIcon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  bottomAction: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, minHeight: 48 },
  bottomActionText: { fontSize: 11, fontWeight: '600' },
  bottomHint: { fontSize: 12 },
  permission: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 28 },
  permissionTitle: { fontSize: 18, fontWeight: '700', marginTop: 6 },
  permissionBody: { fontSize: 13, textAlign: 'center', lineHeight: 19 },
  settingsButton: { minHeight: 44, justifyContent: 'center' },
  settingsText: { fontSize: 13, textDecorationLine: 'underline' },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingVertical: 8 },
  filterTile: { width: 76 },
  filterImage: { width: 76, height: 76, borderRadius: 8, overflow: 'hidden', backgroundColor: '#262626' },
  filterCheck: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: PICKER_BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterName: { fontSize: 11, marginTop: 4, textAlign: 'center' },
  speeds: { flexDirection: 'row', gap: 8, justifyContent: 'center' },
  speedChip: {
    minWidth: 52,
    minHeight: 34,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: '#3A3A3A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  speedChipActive: { backgroundColor: '#FFFFFF' },
  speedText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  speedTextActive: { color: '#000000' },
});
