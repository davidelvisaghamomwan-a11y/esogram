import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, BackHandler, Image, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLayout } from '@/lib/layout';
import { useTheme } from '@/lib/theme';
import { ApiError } from '@/lib/api';
import { aiCharacters, type AiAdminFollowCheck, type AiCharacter, type AiCharacterEntry, type CharacterComment, type HighlightAdminCharacter, type HighlightAdminEntry, type HighlightCheckResult, type InstagramImportJob, type InstagramImportProfile, type ManagedAiCharacter, type ScheduledAiFolder, type ScheduledAiPost, type GoogleDriveFolder, type GoogleDriveFile, type GoogleDriveConnection } from '@/lib/aiCharactersApi';
import { defaultLocalSchedule, localScheduleToIso } from '@/lib/aiSchedule';
import { confirm } from '@/utils/confirm';
import { goBack } from '@/utils/navigation';
import { pickMedia, toPickedMedia, validateMedia, type PickedMedia } from '@/lib/uploads';
import { cancelAiUpload, enqueueAiPost, resumeAiUploads, retryAiUpload } from '@/lib/aiUploadQueue';
import { useAiUploadStore } from '@/store/aiUploadStore';
import { useStaffStore } from '@/store/staffStore';
import { AiCharacterPostBrowser } from '@/components/AiCharacterPostBrowser';
import { BulkScheduleCard } from '@/components/ai/BulkScheduleCard';
import { groupCharacterProfiles, isCharacterFolderOpen, toggleOpenCharacterFolder } from '@/lib/characterProfileFolders';
import type { BulkCharacterTarget } from '@/lib/aiBulkSchedule';
import { parseInstagramProfileInputs } from '@/lib/instagramProfileInput';

const message = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong. Try again.';

function IconTile({ name, colors }: { name: keyof typeof Ionicons.glyphMap; colors: [string, string] }) {
  const theme = useTheme();
  return (
    <LinearGradient colors={colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.iconTile}>
      <Ionicons name={name} size={22} color={theme.overlayText} />
    </LinearGradient>
  );
}

type ImportResolverInfo = { serpApi: boolean; apify: boolean; galleryDl: boolean; instaloader?: boolean };
type InstagramImportBatchItem = {
  input: string;
  username: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  job?: InstagramImportJob;
  profile?: InstagramImportProfile;
  resolver?: ImportResolverInfo;
  error?: string;
};

type CenterTab = 'home' | 'characters' | 'posts' | 'create';
type PostsSection = 'posts' | 'schedule' | 'highlights';
type CreateSection = 'character' | 'compose' | 'import-progress' | 'import-success';
const STAFF_TABS: { key: CenterTab; label: string }[] = [
  { key: 'home', label: 'Home' },
  { key: 'characters', label: 'Characters' },
  { key: 'posts', label: 'Posts' },
  { key: 'create', label: 'Create' },
];
const POSTS_SECTIONS: { key: PostsSection; label: string }[] = [
  { key: 'posts', label: 'Posts' },
  { key: 'schedule', label: 'Scheduled' },
  { key: 'highlights', label: 'Highlights' },
];
const CREATE_SECTIONS: { key: CreateSection; label: string }[] = [
  { key: 'character', label: 'New Character' },
  { key: 'compose', label: 'New Post' },
];

export default function AiCharactersScreen() {
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const { gutter, contentMax, safeBottom } = useLayout();
  const [characters, setCharacters] = useState<AiCharacter[]>([]);
  const [managed, setManaged] = useState<ManagedAiCharacter[] | null>(null);
  const [adminFollow, setAdminFollow] = useState<AiAdminFollowCheck | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [tab, setTab] = useState<CenterTab>('home');
  const [postsSection, setPostsSection] = useState<PostsSection>('posts');
  const [createSection, setCreateSection] = useState<CreateSection>('character');
  const [openDetails, setOpenDetails] = useState<Record<string, boolean>>({});
  const [importOpen, setImportOpen] = useState(false);
  const [googleDrive, setGoogleDrive] = useState<GoogleDriveConnection>({ connected: false, email: null, connectedAt: null });
  const [googleDriveFolders, setGoogleDriveFolders] = useState<GoogleDriveFolder[]>([]);
  const [googleDriveFiles, setGoogleDriveFiles] = useState<GoogleDriveFile[]>([]);
  const [googleDriveCompletedFileIds, setGoogleDriveCompletedFileIds] = useState<string[]>([]);
  const [googleDriveParent, setGoogleDriveParent] = useState<{ id: string; name: string } | null>(null);
  const [googleDriveLoading, setGoogleDriveLoading] = useState(false);
  const [googleDrivePreview, setGoogleDrivePreview] = useState<GoogleDriveFile | null>(null);
  const [googleDriveChoosingCharacter, setGoogleDriveChoosingCharacter] = useState(false);
  const [googleDriveAttaching, setGoogleDriveAttaching] = useState(false);
  const [googleDriveAttachingCharacterId, setGoogleDriveAttachingCharacterId] = useState('');
  const [googleDriveAttached, setGoogleDriveAttached] = useState<{ characterId: string; characterName: string; mediaKey: string; mediaKeys?: string[]; mimeType: string; fileName: string; size: number; originalSize: number } | null>(null);
  const [googleDriveSelectMode, setGoogleDriveSelectMode] = useState(false);
  const [googleDriveSelected, setGoogleDriveSelected] = useState<GoogleDriveFile[]>([]);
  const [googleDriveBatch, setGoogleDriveBatch] = useState<GoogleDriveFile[]>([]);
  const [googleDriveCaption, setGoogleDriveCaption] = useState('');
  const [googleDriveScheduleEnabled, setGoogleDriveScheduleEnabled] = useState(false);

  const [adminFollowOpen, setAdminFollowOpen] = useState(false);
  const [posts, setPosts] = useState<AiCharacterEntry[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [characterSearch, setCharacterSearch] = useState('');
  const [openLetter, setOpenLetter] = useState<string | null>(null);
  const [closedSearchLetters, setClosedSearchLetters] = useState<Record<string, boolean>>({});
  const [postsRevision, setPostsRevision] = useState(0);
  const [postsJump, setPostsJump] = useState<{ id: string } | null>(null);
  const [postsVisited, setPostsVisited] = useState(false);
  const [open, setOpen] = useState<AiCharacterEntry | null>(null);
  const [commentLog, setCommentLog] = useState<{ characterId: string; comments: CharacterComment[] } | null>(null);
  const [replies, setReplies] = useState<AiCharacterEntry[] | null>(null);
  const [actor, setActor] = useState('');
  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const [bio, setBio] = useState('');
  const [avatar, setAvatar] = useState<PickedMedia | null>(null);
  const [photos, setPhotos] = useState<PickedMedia[]>([]);
  const [audioId, setAudioId] = useState('');
  const [audioName, setAudioName] = useState('');
  const [audioArtist, setAudioArtist] = useState('');
  const [video, setVideo] = useState<PickedMedia | null>(null);
  const [concept, setConcept] = useState('');
  const [instagramUrl, setInstagramUrl] = useState('');
  const [instagramProfile, setInstagramProfile] = useState<{ username: string; fullName?: string | null; bio?: string | null; avatar?: string | null; followers?: number; isPrivate?: boolean } | null>(null);
  const [instagramOwnershipConfirmed, setInstagramOwnershipConfirmed] = useState(false);
  const [connectUrls, setConnectUrls] = useState<Record<string, string>>({});
  const [importJob, setImportJob] = useState<InstagramImportJob | null>(null);
  const [importBatch, setImportBatch] = useState<InstagramImportBatchItem[] | null>(null);
  const [importResolver, setImportResolver] = useState<ImportResolverInfo | null>(null);
  const [importedCharacterId, setImportedCharacterId] = useState('');
  const [brief, setBrief] = useState('');
  const [draft, setDraft] = useState('');
  const initialSchedule = useRef(defaultLocalSchedule()).current;
  const [scheduleEnabled, setScheduleEnabled] = useState(false);
  const [scheduleDate, setScheduleDate] = useState(initialSchedule.date);
  const [scheduleTime, setScheduleTime] = useState(initialSchedule.time);
  const [scheduled, setScheduled] = useState<ScheduledAiPost[]>([]);
  const [scheduledFolders, setScheduledFolders] = useState<ScheduledAiFolder[]>([]);
  const [scheduleError, setScheduleError] = useState('');
  const [scheduleEditId, setScheduleEditId] = useState('');
  const [scheduleEditCaption, setScheduleEditCaption] = useState('');
  const [scheduleEditDate, setScheduleEditDate] = useState('');
  const [scheduleEditTime, setScheduleEditTime] = useState('');
  const [highlightFolders, setHighlightFolders] = useState<HighlightAdminCharacter[]>([]);
  const [highlightRemoved, setHighlightRemoved] = useState(0);
  const [closedLetters, setClosedLetters] = useState<Record<string, boolean>>({});
  const [previewHighlight, setPreviewHighlight] = useState<Record<string, boolean>>({});
  const [highlightPages, setHighlightPages] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const uploadJobs = useAiUploadStore((state) => state.jobs);
  const completedUploads = useAiUploadStore((state) => state.completedTick);
  const staffAccess = useStaffStore((state) => state.hasAccess);
  const checkStaff = useStaffStore((state) => state.check);
  const uploadsSeen = useRef(0);
  const lock = useRef(true);
  const scroll = useRef<ScrollView>(null);
  const activeActors = managed?.filter((character) => character.active && character.id !== open?.character_id) ?? [];
  const selected = activeActors.find((character) => character.id === actor);
  const activeCount = managed ? managed.filter((character) => character.active).length : characters.length;
  const pausedCount = managed ? managed.filter((character) => !character.active).length : 0;
  const totalPosts = managed ? managed.reduce((sum, character) => sum + (character.post_count ?? 0), 0) : 0;
  const linkedCount = managed ? managed.filter((character) => character.instagram_username).length : 0;
  const importErrors = managed ? managed.filter((character) => character.instagram_last_error) : [];
  const syncable = managed ? managed.filter((character) => character.active && character.instagram_username) : [];
  const effectiveTab: CenterTab = managed === null ? 'posts' : tab;
  const staffPosts = effectiveTab === 'posts' && managed !== null && postsSection === 'posts';
  const isStaff = managed !== null;
  const isImportScreen = effectiveTab === 'create' && (createSection === 'import-progress' || createSection === 'import-success');
  const filterCharacters: (AiCharacter & { active?: number | boolean })[] = managed ?? characters;
  const bulkCharacters: BulkCharacterTarget[] = useMemo(
    () => (managed ?? []).map((character) => ({ id: character.id, name: character.name, bio: character.bio })),
    [managed]
  );

  const characterFolders = useMemo(
    () => groupCharacterProfiles(managed ?? [], characterSearch),
    [managed, characterSearch]
  );

  // Android Back closes an open folder before it leaves the screen.
  useEffect(() => {
    if (Platform.OS !== 'android' || (!openLetter && !characterSearch.trim())) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (openLetter) {
        setOpenLetter(null);
        return true;
      }
      setCharacterSearch('');
      setClosedSearchLetters({});
      return true;
    });
    return () => subscription.remove();
  }, [openLetter, characterSearch]);

  const load = useCallback(async (character = '') => {
    const admin = await aiCharacters.manage().catch((problem) => {
      if (problem instanceof ApiError && (problem.status === 401 || problem.status === 403)) return null;
      throw problem;
    });
    const safeCharacters = Array.isArray(admin?.characters) ? admin.characters : [];
    setManaged(admin ? safeCharacters : null);
    setIsAdmin(Boolean(admin?.is_admin));
    setAdminFollow(null);
    if (admin?.is_admin) {
      // The follow-check endpoint is auxiliary; malformed or unavailable
      // data must never prevent staff from opening the character manager.
      const follow = await aiCharacters.adminFollowCheck().catch(() => null);
      setAdminFollow(follow ? {
        ...follow,
        total: Number(follow.total) || 0,
        following: Number(follow.following) || 0,
        missing: Array.isArray(follow.missing) ? follow.missing : [],
      } : null);
    }
    if (!admin) {
      const [directory, feed] = await Promise.all([aiCharacters.list(), aiCharacters.posts(character)]);
      // Malformed responses must show an empty list, not close the screen.
      setCharacters(Array.isArray(directory?.characters) ? directory.characters : []);
      setPosts(Array.isArray(feed?.posts) ? feed.posts : []);
      setNext(typeof feed?.next === 'string' ? feed.next : null);
    }
  }, []);

  const refreshGoogleDrive = useCallback(async () => {
    const status = await aiCharacters.googleDriveStatus();
    setGoogleDrive(status);
    if (!status.connected) {
      setGoogleDriveFolders([]);
      setGoogleDriveFiles([]);
      setGoogleDriveParent(null);
      return;
    }
    const [result, media] = await Promise.all([aiCharacters.googleDriveFolders(), aiCharacters.googleDriveFiles()]);
    setGoogleDriveFolders(Array.isArray(result.folders) ? result.folders : []);
    setGoogleDriveFiles(Array.isArray(media.files) ? media.files : []);
    setGoogleDriveParent(null);
  }, []);

  const loadGoogleDriveFolders = useCallback(async (parentId?: string, parentName?: string) => {
    setGoogleDriveLoading(true);
    try {
      const [result, media] = await Promise.all([aiCharacters.googleDriveFolders(parentId), aiCharacters.googleDriveFiles(parentId)]);
      setGoogleDriveFolders(Array.isArray(result.folders) ? result.folders : []);
      setGoogleDriveFiles(Array.isArray(media.files) ? media.files : []);
      setGoogleDriveParent(parentId ? { id: parentId, name: parentName || 'Folder' } : null);
    } finally {
      setGoogleDriveLoading(false);
    }
  }, []);

  const connectGoogleDrive = useCallback(async () => {
    const result = await aiCharacters.googleDriveConnect();
    await Linking.openURL(result.authorizationUrl);
  }, []);

  const attachGoogleDriveFile = useCallback(async (character: ManagedAiCharacter) => {
    const batch = googleDriveBatch.length > 1 ? googleDriveBatch : googleDrivePreview ? [googleDrivePreview] : [];
    if (!batch.length || googleDriveAttaching) return;
    setGoogleDriveAttaching(true);
    setGoogleDriveAttachingCharacterId(character.id);
    setError('');
    setNotice('');
    try {
      const saved: { file: GoogleDriveFile; mediaKey: string; mimeType: string; size: number; originalSize: number }[] = [];
      for (const file of batch) {
        const result = await aiCharacters.googleDriveAttach(file.id, character.id);
        if (!result.mediaKey) throw new Error(`Google Drive finished without returning the saved media file for ${file.name}. Please retry.`);
        saved.push({ file, mediaKey: result.mediaKey, mimeType: result.mimeType || file.mimeType, size: Number(result.size ?? 0), originalSize: Number(result.originalSize ?? result.size ?? 0) });
        setGoogleDriveCompletedFileIds((current) => current.includes(file.id) ? current : [...current, file.id]);
      }
      const isCarousel = saved.length > 1;
      const totalSize = saved.reduce((sum, item) => sum + item.size, 0);
      const totalOriginal = saved.reduce((sum, item) => sum + item.originalSize, 0);
      setGoogleDriveAttached({
        characterId: character.id, characterName: character.name, mediaKey: saved[0].mediaKey,
        mediaKeys: isCarousel ? saved.map((item) => item.mediaKey) : undefined,
        mimeType: saved[0].mimeType, fileName: isCarousel ? `Carousel (${saved.length} photos)` : saved[0].file.name,
        size: totalSize, originalSize: totalOriginal,
      });
      setGoogleDriveChoosingCharacter(false);
      const generated = await aiCharacters.draft({
        kind: 'post', characterId: character.id,
        brief: isCarousel
          ? `Write a natural, engaging Esogram caption for a photo carousel of ${saved.length} attached photos. Do not claim details that cannot be established from the filenames. Return only the caption.`
          : `Write a natural, engaging Esogram caption for the attached ${saved[0].file.mimeType.startsWith('video/') ? 'video' : 'photo'} named “${saved[0].file.name}”. Do not claim details that cannot be established from the filename. Return only the caption.`,
      });
      setGoogleDriveCaption(generated.draft);
      const mb = (bytes: number) => (bytes / (1024 * 1024)).toFixed(1);
      setNotice(isCarousel
        ? `${saved.length} photos compressed from ${mb(totalOriginal)} MB to ${mb(totalSize)} MB, then saved to Esogram for ${character.name} as one carousel. Review the caption before publishing.`
        : `${saved[0].file.name} compressed from ${mb(totalOriginal)} MB to ${mb(totalSize)} MB, then saved to Esogram for ${character.name}. Review the caption before publishing.`);
    } catch (problem) {
      setError(message(problem));
    } finally {
      setGoogleDriveAttaching(false);
      setGoogleDriveAttachingCharacterId('');
    }
  }, [googleDrivePreview, googleDriveBatch, googleDriveAttaching]);

  const toggleGoogleDriveSelected = (file: GoogleDriveFile) => {
    setGoogleDriveSelected((current) => {
      if (current.some((item) => item.id === file.id)) return current.filter((item) => item.id !== file.id);
      return current.length >= 10 ? current : [...current, file];
    });
  };

  const openGoogleDriveCarousel = () => {
    if (googleDriveSelected.length < 2) return;
    setGoogleDriveBatch(googleDriveSelected);
    setGoogleDrivePreview(googleDriveSelected[0]);
    setGoogleDriveChoosingCharacter(false);
  };

  const publishGoogleDrivePost = async () => {
    if (!googleDriveAttached) return;
    const scheduledAt = googleDriveScheduleEnabled ? localScheduleToIso(scheduleDate, scheduleTime) : undefined;
    if (googleDriveScheduleEnabled && !scheduledAt) throw new Error('Choose a valid future date and time.');
    await aiCharacters.publishPrepared({
      characterId: googleDriveAttached.characterId, body: googleDriveCaption.trim(),
      ...(scheduledAt ? { scheduledAt } : {}),
      ...(googleDriveAttached.mimeType.startsWith('video/') ? { videoKey: googleDriveAttached.mediaKey } : { mediaKeys: googleDriveAttached.mediaKeys ?? [googleDriveAttached.mediaKey] }),
    });
    const completed = googleDriveAttached;
    setGoogleDriveAttached(null); setGoogleDrivePreview(null); setGoogleDriveChoosingCharacter(false); setGoogleDriveScheduleEnabled(false); setGoogleDriveBatch([]); setGoogleDriveSelected([]); setGoogleDriveSelectMode(false);
    setPostsRevision((value) => value + 1);
    await Promise.all([load().catch(() => {}), loadSchedule().catch(() => {})]);
    setNotice(scheduledAt ? `${completed.fileName} is scheduled for ${new Date(scheduledAt).toLocaleString()}.` : `${completed.fileName} was published for ${completed.characterName}.`);
  };

  useEffect(() => {
    if (!googleDrivePreview) setGoogleDriveBatch([]);
  }, [googleDrivePreview]);

  useEffect(() => {
    if (managed === null) return;
    void refreshGoogleDrive().catch(() => {});
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refreshGoogleDrive().catch(() => {});
    });
    return () => subscription.remove();
  }, [managed, refreshGoogleDrive]);

  const refreshHighlights = useCallback(async () => {
    const result = await aiCharacters.highlightFolders();
    setHighlightFolders(Array.isArray(result.characters) ? result.characters : []);
    setHighlightRemoved(Number(result.removed_pre_2026 ?? 0));
  }, []);

  const loadSchedule = useCallback(async () => {
    try {
      const result = await aiCharacters.scheduledGrouped();
      const folders = Array.isArray(result.folders) ? result.folders : [];
      setScheduledFolders(folders);
      setScheduled(folders.flatMap((folder) =>
        (Array.isArray(folder.characters) ? folder.characters : []).flatMap((character) =>
          Array.isArray(character.posts) ? character.posts : []
        )
      ));
      setScheduleError('');
    } catch (problem) {
      setScheduleError(message(problem));
    }
  }, []);

  useEffect(() => {
    void checkStaff();
  }, [checkStaff]);

  useEffect(() => {
    if (isStaff && (effectiveTab === 'home' || (effectiveTab === 'posts' && postsSection === 'schedule'))) void loadSchedule();
  }, [effectiveTab, isStaff, postsSection, loadSchedule]);

  useEffect(() => {
    // Only signed-in staff load characters, posts, schedules and uploads.
    if (staffAccess !== true) return;
    void load().catch((problem) => setError(message(problem))).finally(() => {
      lock.current = false;
      setBusy(false);
    });
    // Continue any upload that was saved before the app closed.
    void resumeAiUploads();
  }, [load, staffAccess]);

  useEffect(() => {
    if (effectiveTab !== 'posts' || postsSection !== 'highlights' || managed === null) return;
    void refreshHighlights().catch((problem) => setError(message(problem)));
  }, [effectiveTab, managed, postsSection, refreshHighlights]);

  // A finished background upload adds its post without locking this screen.
  useEffect(() => {
    if (completedUploads === uploadsSeen.current) return;
    uploadsSeen.current = completedUploads;
    setPostsRevision((value) => value + 1);
    if (effectiveTab === 'posts' && postsSection === 'schedule') void loadSchedule();
  }, [completedUploads, effectiveTab, postsSection, loadSchedule]);

  async function perform(operation: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await operation();
    } catch (problem) {
      setError(message(problem));
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }

  const goTab = (nextTab: CenterTab) => {
    if (managed === null && nextTab !== 'posts') return;
    if (nextTab === 'posts') setPostsVisited(true);
    if (nextTab === 'home' || nextTab === 'characters') {
      setOpenLetter(null);
      setClosedSearchLetters({});
    }
    if (nextTab === 'home' || nextTab === 'characters') void load().catch((problem) => setError(message(problem)));
    setTab(nextTab);
    scroll.current?.scrollTo({ y: 0, animated: false });
  };
  const goPosts = (section: PostsSection = 'posts') => {
    setPostsSection(section);
    goTab('posts');
  };
  const goCreate = (section: CreateSection = 'character') => {
    setCreateSection(section);
    void load().catch((problem) => setError(message(problem)));
    goTab('create');
  };
  function syncAllInstagram() {
    void perform(async () => {
      if (!syncable.length) throw new Error('No active characters are connected to Instagram.');
      let imported = 0;
      let failed = 0;
      for (const character of syncable) {
        try {
          const result = await aiCharacters.syncInstagram(character.id);
          imported += result.imported;
        } catch {
          failed += 1;
        }
      }
      await load(filter);
      await loadSchedule().catch(() => {});
      setPostsRevision((value) => value + 1);
      const succeeded = syncable.length - failed;
      setNotice(`Synced ${succeeded} of ${syncable.length} connected ${syncable.length === 1 ? 'character' : 'characters'}: ${imported} new ${imported === 1 ? 'post' : 'posts'} scheduled${failed ? `, ${failed} failed` : ''}.`);
    });
  }

  const box = [styles.card, { borderColor: theme.border, backgroundColor: theme.surface }];
  function button(label: string, onPress: () => void, disabled = false, chosen = false, destructive = false) {
    return (
      <Pressable accessibilityRole="button" disabled={busy || disabled} accessibilityState={{ disabled: busy || disabled }}
        onPress={onPress} style={[styles.button, {
          borderColor: destructive ? theme.danger : theme.border,
          backgroundColor: chosen ? theme.aiSurface : theme.background,
          opacity: busy || disabled ? 0.5 : 1,
        }]}>
        <Text style={{ color: destructive ? theme.danger : theme.text, fontWeight: '600' }}>{label}</Text>
      </Pressable>
    );
  }
  function input(label: string, value: string, change: (value: string) => void, maxLength: number, multiline = false, accessibilityLabel = label) {
    return (
      <TextInput accessibilityLabel={accessibilityLabel} placeholder={label} placeholderTextColor={theme.textMuted}
        editable={!busy} maxLength={maxLength} value={value} onChangeText={change} multiline={multiline}
        style={[styles.input, multiline && styles.multiline, { color: theme.text, borderColor: theme.border, backgroundColor: theme.background }]} />
    );
  }
  async function importInstagramProfile() {
    if (!instagramOwnershipConfirmed) throw new Error('Confirm that you own these profiles or have permission to create their AI representations.');
    const resumable = importBatch?.some((item) => item.status === 'running' || item.status === 'pending') ? importBatch : null;
    const parsed = resumable ? null : parseInstagramProfileInputs(instagramUrl);
    let batch: InstagramImportBatchItem[] = resumable
      ? resumable.map((item) => ({ ...item }))
      : (parsed ?? []).map((item) => ({ input: item.input, username: item.username, status: 'pending' as const }));
    if (!batch.length) throw new Error('Enter at least one Instagram profile link.');
    setCreateSection('import-progress');
    goTab('create');
    const multi = batch.length > 1;
    const interrupted = (problem: unknown) => {
      if (problem instanceof ApiError && problem.status < 500) return problem;
      return new Error('The Instagram import was interrupted. Select Continue import to pick up from the last saved progress.');
    };
    if (!resumable) {
      setImportJob(null);
      setImportResolver(null);
      setImportedCharacterId('');
      setInstagramProfile(null);
      setImportBatch(batch);
    }
    const completed: { username: string; job: InstagramImportJob; resolver?: ImportResolverInfo }[] = [];
    const failures: string[] = [];
    let lastJob: InstagramImportJob | null = null;
    let lastProfile: InstagramImportProfile | null = null;
    let lastResolver: ImportResolverInfo | null = null;
    let lastCharacterId = '';
    const addCompleted = (item: InstagramImportBatchItem) => {
      if (!item.job) return;
      const username = item.profile?.username ?? item.job.username ?? item.username;
      completed.push({ username, job: item.job, resolver: item.resolver });
      lastJob = item.job;
      if (item.profile) lastProfile = item.profile;
      if (item.resolver) lastResolver = item.resolver;
      if (item.job.characterId) lastCharacterId = item.job.characterId;
    };
    for (let index = 0; index < batch.length; index += 1) {
      const item = batch[index];
      if (item.status === 'completed') {
        addCompleted(item);
        continue;
      }
      if (item.status === 'failed') {
        failures.push(`@${item.username}: ${item.error ?? 'Import failed.'}`);
        continue;
      }
      batch[index] = { ...item, status: 'running', error: undefined };
      batch = [...batch];
      setImportBatch(batch);
      let job: InstagramImportJob | null = item.job?.status === 'running' ? item.job : null;
      let profile: InstagramImportProfile = item.profile ?? job?.profile ?? { username: item.username };
      let resolver: ImportResolverInfo | null = item.resolver ?? lastResolver;
      let characterId = item.job?.characterId ?? '';
      if (job) {
        // A step may have finished even if the phone lost its response. Read
        // the saved cursor before asking the Worker to process another batch.
        try {
          ({ job } = await aiCharacters.instagramImportStatus(job.id));
        } catch (problem) {
          const error = interrupted(problem);
          batch[index] = { ...batch[index], status: 'running', error: message(error) };
          setImportBatch([...batch]);
          throw error;
        }
        profile = item.profile ?? instagramProfile ?? job.profile ?? { username: item.username };
        characterId = job.characterId;
      } else {
        setInstagramProfile(null);
        try {
          const started = await aiCharacters.startInstagramImport(item.input, true, true);
          job = started.job;
          profile = started.profile ?? job.profile ?? { username: item.username };
          characterId = started.character.id;
          resolver = started.resolver;
          setInstagramProfile({ ...profile, isPrivate: false });
          setImportResolver(resolver);
          setName(profile.fullName?.trim() || profile.username);
          setHandle(started.character.handle);
          const profileBrief = [
            'Original AI character created from public profile information of an Instagram account. Do not claim to be the real account owner; imported posts keep their original captions and credit their source.',
            `Instagram profile: @${profile.username}`,
            `Display name: ${profile.fullName || profile.username}`,
            `Bio: ${profile.bio || 'No public bio'}`,
            `Followers: ${profile.followers ?? 'unknown'}`,
          ].join('\n').slice(0, 3000);
          setConcept(profileBrief);
          setBio((profile.bio || '').slice(0, 240));
        } catch (problem) {
          if (problem instanceof ApiError && problem.status >= 400 && problem.status < 500) {
            const error = message(problem);
            batch[index] = { ...batch[index], status: 'failed', error };
            setImportBatch([...batch]);
            failures.push(`@${item.username}: ${error}`);
            continue;
          }
          batch[index] = { ...batch[index], status: 'pending', error: message(problem) };
          setImportBatch([...batch]);
          if (problem instanceof ApiError) throw problem;
          throw new Error('Could not reach Esogram to start the import. Select Continue import to try again.');
        }
      }
      if (!job) {
        failures.push(`@${item.username}: Import could not start.`);
        continue;
      }
      batch[index] = { ...batch[index], status: 'running', job, profile, resolver: resolver ?? undefined, error: undefined };
      batch = [...batch];
      setImportJob(job);
      setImportBatch(batch);
      try {
        for (let step = 0; step < 300 && job.status === 'running'; step += 1) {
          ({ job } = await aiCharacters.instagramImportStep(job.id));
          batch[index] = { ...batch[index], job };
          batch = [...batch];
          setImportJob(job);
          setImportBatch(batch);
          if (job.done || job.status !== 'running') break;
        }
      } catch (problem) {
        const error = interrupted(problem);
        batch[index] = { ...batch[index], status: 'running', job, error: message(error) };
        setImportBatch([...batch]);
        throw error;
      }
      lastJob = job;
      lastProfile = profile;
      if (resolver) lastResolver = resolver;
      if (characterId) lastCharacterId = characterId;
      if (job.status === 'completed') {
        batch[index] = { ...batch[index], status: 'completed', job, error: undefined };
        addCompleted(batch[index]);
      } else {
        const error = `Import stopped at page ${job.page}. ${job.resolverError ?? job.lastError ?? 'Try the import again.'}`;
        batch[index] = { ...batch[index], status: 'failed', job, error };
        failures.push(`@${profile.username}: ${error}`);
      }
      batch = [...batch];
      setImportBatch(batch);
    }
    if (lastJob) setImportJob(lastJob);
    if (lastProfile) setInstagramProfile({ ...lastProfile, isPrivate: false });
    if (lastResolver) setImportResolver(lastResolver);
    if (lastCharacterId) {
      setImportedCharacterId(lastCharacterId);
      setActor(lastCharacterId);
      setPostsJump({ id: lastCharacterId });
      setPostsRevision((value) => value + 1);
      setOpen(null);
      setReplies(null);
      await load(lastCharacterId).catch(() => {});
    }
    if (!completed.length) {
      throw new Error(failures.length ? `No profiles were imported. ${failures.join(' | ')}` : 'No profiles were imported.');
    }
    const completionText = (username: string, job: InstagramImportJob, resolver?: ImportResolverInfo) => {
      const base = `Imported @${username}: profile picture ${job.avatarImported ? 'saved' : 'not available'}, ${job.photos} photos, ${job.carousels} carousels, ${job.videos} videos and ${job.reels} Reels. ${job.skipped} unavailable, ${job.failed} failed.`;
      return resolver && !resolver.apify && !resolver.galleryDl && !resolver.instaloader
        ? `${base} Full carousel slides and video files need APIFY_TOKEN or the optional gallery-dl service; only provider-returned media was imported.`
        : base;
    };
    if (!multi) {
      const only = completed[0];
      setNotice(completionText(only.username, only.job, only.resolver));
    } else {
      const successText = `Imported ${completed.length} of ${batch.length} profiles: ${completed.map((entry) => `@${entry.username} (${entry.job.photos} photos, ${entry.job.carousels} carousels, ${entry.job.videos} videos, ${entry.job.reels} Reels)`).join(', ')}.`;
      const failureText = failures.length ? ` Failed: ${failures.join(' | ')}` : '';
      setNotice(`${successText}${failureText}`);
    }
    setCreateSection('import-success');
    goTab('create');
  }

  function resetComposer() {
    setDraft('');
    setBrief('');
    setPhotos([]);
    setVideo(null);
    setAudioId('');
    setAudioName('');
    setAudioArtist('');
    setScheduleEnabled(false);
  }
  async function selectPhoto(set: (value: PickedMedia | null) => void) {
    try {
      const selectedPhoto = await pickMedia('image');
      if (!selectedPhoto) return;
      if (validateMedia(selectedPhoto) || !['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(selectedPhoto.mimeType)) {
        setError('Choose a JPEG, PNG, WebP or GIF photo up to 8 MB.');
        return;
      }
      setError('');
      set(selectedPhoto);
    } catch (problem) {
      setError(message(problem));
    }
  }
  function photoPicker(label: string, selectedPhoto: PickedMedia | null, set: (value: PickedMedia | null) => void) {
    return <View style={styles.actions}>
      {button(selectedPhoto ? `Change ${label}` : `Choose ${label}`, () => void selectPhoto(set))}
      {selectedPhoto ? <>
        <Image source={{ uri: selectedPhoto.uri }} accessibilityLabel={`${label} preview`} style={styles.avatarPreview} />
        {button(`Remove ${label}`, () => set(null))}
      </> : null}
    </View>;
  }
  async function selectPostPhotos() {
    try {
      if (Platform.OS !== 'web') {
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) { setError('Allow photo library access to select photos.'); return; }
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: 10, quality: 0.9,
      });
      if (result.canceled) return;
      const selectedPhotos = result.assets.map((asset) => toPickedMedia(asset, 'image'));
      const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
      if (selectedPhotos.length > 10 || selectedPhotos.some((photo) => validateMedia(photo) || !allowed.includes(photo.mimeType))) {
        setError('Choose up to 10 JPEG, PNG, WebP or GIF photos, each up to 8 MB.');
        return;
      }
      if (selectedPhotos.reduce((total, photo) => total + (photo.fileSize ?? 0), 0) > 32 * 1024 * 1024) {
        setError('The selected photos must total no more than 32 MB.');
        return;
      }
      setError('');
      setVideo(null);
      setPhotos(selectedPhotos);
    } catch (problem) { setError(message(problem)); }
  }
  async function selectPostVideo() {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['videos'], quality: 0.9,
      });
      if (result.canceled || !result.assets[0]) return;
      const selectedVideo = toPickedMedia(result.assets[0], 'video');
      const allowed = ['video/mp4', 'video/quicktime', 'video/webm', 'video/3gpp'];
      if (validateMedia(selectedVideo) || !allowed.includes(selectedVideo.mimeType) || (selectedVideo.fileSize ?? 0) > 80 * 1024 * 1024) {
        setError('Choose an MP4, MOV or WebM video up to 80 MB.');
        return;
      }
      setError('');
      setPhotos([]);
      setVideo(selectedVideo);
    } catch (problem) { setError(message(problem)); }
  }
  function chooseFilter(id: string) {
    if (managed !== null) {
      setPostsJump({ id });
      setOpen(null);
      setReplies(null);
      resetComposer();
      goPosts('posts');
      return;
    }
    void perform(async () => {
      await load(id);
      setFilter(id);
      setOpen(null);
      setReplies(null);
      resetComposer();
      goTab('posts');
    });
  }
  function inspect(post: AiCharacterEntry) {
    void perform(async () => {
      const result = await aiCharacters.replies(post.id);
      setOpen(post);
      setReplies(result.replies);
      resetComposer();
      if (managed !== null) goCreate('compose');
    });
  }
  function deleteProfile(character: ManagedAiCharacter) {
    void perform(async () => {
      if (!await confirm({
        title: `Delete ${character.name}?`,
        message: 'This removes the profile, its posts, comments, follows and media. This cannot be undone.',
        confirmLabel: 'Delete profile',
        destructive: true,
      })) return;
      await aiCharacters.remove(character.id);
      if (actor === character.id) resetComposer();
      if (open?.character_id === character.id) { setOpen(null); setReplies(null); }
      const nextFilter = filter === character.id ? '' : filter;
      setFilter(nextFilter);
      await load(nextFilter);
      setPostsJump({ id: '' });
      setPostsRevision((value) => value + 1);
      setNotice(`${character.name} was permanently deleted.`);
      goTab('characters');
    });
  }
  const refresh = () => void perform(async () => {
    await load(filter);
    if (effectiveTab === 'home' || (effectiveTab === 'posts' && postsSection === 'schedule')) await loadSchedule();
    if (open) setReplies((await aiCharacters.replies(open.id)).replies);
  });

  function startScheduleEdit(post: ScheduledAiPost) {
    const when = new Date(post.scheduled_at);
    const pad = (value: number) => String(value).padStart(2, '0');
    setScheduleEditId(post.id);
    setScheduleEditCaption(post.body ?? '');
    setScheduleEditDate(`${when.getFullYear()}-${pad(when.getMonth() + 1)}-${pad(when.getDate())}`);
    setScheduleEditTime(`${pad(when.getHours())}:${pad(when.getMinutes())}`);
    setError('');
    setNotice('');
  }

  async function generateAndScheduleWeek() {
    if (!selected) throw new Error('Choose an active character first.');
    const start = new Date(`${scheduleDate}T${scheduleTime}:00`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(scheduleDate) || !/^\d{2}:\d{2}$/.test(scheduleTime)
      || !Number.isFinite(start.getTime()) || start.getTime() <= Date.now()) {
      throw new Error('Choose a valid future start date and time.');
    }
    let created = 0;
    try {
      for (let day = 0; day < 7; day += 1) {
        const publishAt = new Date(start);
        publishAt.setDate(start.getDate() + day);
        const dayBrief = [
          `Create day ${day + 1} of a seven-day original content series for ${selected.name}.`,
          `Character bio: ${selected.bio}`,
          `Creator direction: ${brief.trim() || concept.trim() || 'Use the character bio and imported creator references.'}`,
          'Write one engaging, distinct Esogram social caption. Vary the topic and format across the week. Avoid repeating previous days, do not claim to be a real person, and return only the caption.',
          `This is day ${day + 1}; make its angle distinct from the other days.`,
        ].join('\n');
        const generated = await aiCharacters.draft({ kind: 'post', characterId: selected.id, brief: dayBrief });
        const visualPrompt = [
          `Create an original, polished social-media photograph for the fictional AI character ${selected.name}.`,
          `Character bio and creative direction: ${selected.bio}. ${concept.trim()}`,
          `Today's post theme: ${generated.draft}`,
          'Create a fresh scene that visually supports the caption. Do not depict or imitate a real person, do not recreate an Instagram post, do not include logos, watermarks or written text. Natural editorial photography, coherent lighting, strong composition, square 1:1 image.',
        ].join(' ').slice(0, 1800);
        await aiCharacters.generateAndSchedule(selected.id, generated.draft, visualPrompt, publishAt.toISOString());
        created += 1;
      }
    } catch (problem) {
      await load(filter);
      if (created > 0) throw new Error(`Generated and scheduled ${created} of 7 posts. The remaining posts were not scheduled. ${message(problem)}`);
      throw problem;
    }
    await load(filter);
    setPostsRevision((value) => value + 1);
    setNotice(`Generated and scheduled all 7 original AI image posts with captions for ${selected.name} on Esogram. You can cancel any of them below.`);
  }

  const when = (value?: string | null) => (value ? new Date(value).toLocaleString() : '—');
  const highlightResultText = (name: string, result: HighlightCheckResult) => {
    if (result.skipped) return result.reason === 'paused' ? `${name} is paused. The check was skipped.` : `${name} was skipped.`;
    const removed = result.removedPre2026 ? `, ${result.removedPre2026} pre-2026 removed` : '';
    return `${name}: ${result.newItems ?? 0} new highlight ${(result.newItems ?? 0) === 1 ? 'item' : 'items'}${removed}${result.heldItems ? `, ${result.heldItems} held as Unknown date` : ''}. Next check ${when(result.nextCheckAt)}.`;
  };
  const checkHighlightCharacter = (character: HighlightAdminCharacter) => {
    void perform(async () => {
      try {
        const result = await aiCharacters.checkHighlights(character.id);
        setNotice(highlightResultText(character.name, result));
      } finally {
        await refreshHighlights().catch(() => {});
      }
    });
  };
  const checkAllHighlightCharacters = () => {
    void perform(async () => {
      try {
        const result = await aiCharacters.checkAllHighlights();
        setNotice(`Checked ${result.checked} ${result.checked === 1 ? 'character' : 'characters'}: ${result.newItems} new highlight ${result.newItems === 1 ? 'item' : 'items'}${result.failed ? `, ${result.failed} failed` : ''}.`);
      } finally {
        await refreshHighlights().catch(() => {});
      }
    });
  };
  const toggleHighlightPaused = (highlight: HighlightAdminEntry) => {
    void perform(async () => {
      await aiCharacters.setHighlightPaused(highlight.id, !highlight.paused);
      await refreshHighlights();
      setNotice(`“${highlight.title}” is now ${highlight.paused ? 'active' : 'paused'}.`);
    });
  };
  const deleteAdminHighlight = (highlight: HighlightAdminEntry) => {
    void perform(async () => {
      if (!await confirm({
        title: `Delete “${highlight.title}”?`,
        message: 'This removes the highlight from Esogram and blocks it from automatic fetch. The Instagram highlight is not changed.',
        confirmLabel: 'Delete highlight', destructive: true,
      })) return;
      await aiCharacters.removeHighlight(highlight.id);
      await refreshHighlights();
      setNotice(`Deleted “${highlight.title}”. It will not be fetched again.`);
    });
  };
  const deleteAdminHighlightItem = (highlight: HighlightAdminEntry, itemId: string) => {
    void perform(async () => {
      await aiCharacters.removeHighlightItem(highlight.id, itemId);
      await refreshHighlights();
      setNotice(`Deleted one item from “${highlight.title}”. It is blocked from automatic fetch.`);
    });
  };
  const highlightLetters = Array.from(new Set(highlightFolders.map((character) => {
    const first = character.name.trim().slice(0, 1).toUpperCase();
    return /[A-Z]/.test(first) ? first : '#';
  }))).sort((a, b) => (a === '#' ? 1 : b === '#' ? -1 : a.localeCompare(b)));

  const uploadPanel = uploadJobs.length ? (
    <View style={box}>
      <Text style={[styles.heading, { color: theme.text }]}>Background uploads</Text>
      <Text style={{ color: theme.textMuted }}>Each post is saved now and uploads on its own. You can keep working.</Text>
      {uploadJobs.map((job) => (
        <View key={job.id} style={[styles.uploadRow, { borderColor: theme.border }]}>
          {job.previewUri ? <Image source={{ uri: job.previewUri }} accessibilityLabel="Upload preview" style={styles.uploadThumb} /> : null}
          <View style={styles.grow}>
            <Text style={{ color: theme.text, fontWeight: '600' }}>
              {job.characterName} · {job.status === 'done' ? (job.resultScheduledAt ? 'Scheduled' : 'Published') : job.status === 'failed' ? 'Upload failed' : `${job.progress}%`}
            </Text>
            <Text style={{ color: job.status === 'failed' ? theme.danger : theme.textMuted }}>
              {job.error ?? job.phase}{job.body ? ` · ${job.body.slice(0, 80)}` : ''}
            </Text>
            {job.status !== 'failed' && job.status !== 'done' ? (
              <View style={[styles.progressTrack, { backgroundColor: theme.skeleton }]}>
                <View style={[styles.progressFill, { backgroundColor: theme.ai, width: `${Math.max(4, Math.min(100, job.progress))}%` as `${number}%` }]} />
              </View>
            ) : null}
            {job.status !== 'done' ? (
              <View style={styles.actions}>
                {job.status === 'failed' ? button('Retry upload', () => retryAiUpload(job.id)) : null}
                {button('Cancel upload', () => cancelAiUpload(job.id), false, false, true)}
              </View>
            ) : null}
          </View>
        </View>
      ))}
    </View>
  ) : null;

  if (staffAccess === null) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top', 'left', 'right']}>
        <View style={[styles.content, { maxWidth: contentMax, padding: gutter }]}>
          <ActivityIndicator accessibilityLabel="Checking access" color={theme.ai} />
        </View>
      </SafeAreaView>
    );
  }

  if (staffAccess === false) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top', 'left', 'right']}>
        <View style={[styles.content, { maxWidth: contentMax, padding: gutter }]}>
          <View style={styles.row}>
            <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => goBack('/studio')} style={styles.back}>
              <Text style={{ color: theme.text }}>Back</Text>
            </Pressable>
            <Text style={[styles.title, { color: theme.text }]}>AI Studio</Text>
          </View>
          <View style={[styles.card, { borderColor: theme.border, backgroundColor: theme.surface, alignItems: 'center', gap: 8, paddingVertical: 32 }]}>
            <Ionicons name="lock-closed-outline" size={32} color={theme.textMuted} />
            <Text style={{ color: theme.text, fontWeight: '700', fontSize: 16 }}>Staff only</Text>
            <Text style={{ color: theme.textMuted, textAlign: 'center' }}>AI Character Studio is for Esogram administrators and moderators.</Text>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  function sectionChips<T extends string>(items: { key: T; label: string }[], current: T, pick: (key: T) => void) {
    return (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={[styles.tabs, styles.subTabs]}
        accessibilityRole="tablist">
        {items.map((item) => {
          const chosen = current === item.key;
          return (
            <Pressable key={item.key} accessibilityRole="tab" accessibilityState={{ selected: chosen }}
              onPress={() => pick(item.key)}
              style={[styles.subTab, { borderColor: chosen ? theme.ai : theme.border, backgroundColor: chosen ? theme.aiSurface : theme.surface }]}>
              <Text style={{ color: chosen ? theme.ai : theme.text, fontWeight: '600' }}>{item.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    );
  }

  const header = <>
        <View style={styles.row}>
          {!staffPosts ? <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => goBack('/studio')} style={styles.back}>
            <Text style={{ color: theme.text }}>Back</Text>
          </Pressable> : null}
          <Text style={[styles.title, { color: theme.text }]}>AI Studio</Text>
        </View>
        {managed !== null ? (
          <View style={styles.row}>
            <View style={[styles.badge, { backgroundColor: theme.aiSurface, borderColor: theme.border }]}>
              <Text style={{ color: theme.ai, fontWeight: '700' }}>{isAdmin ? 'Administrator' : 'Moderator'}</Text>
            </View>
            {!staffPosts ? button('Refresh', refresh) : null}
          </View>
        ) : button('Refresh', refresh)}
        {busy && <ActivityIndicator accessibilityLabel="Loading" color={theme.ai} />}
        {error ? <Text accessibilityRole="alert" style={{ color: theme.danger }}>{error}</Text> : null}
        {notice ? <Text accessibilityLiveRegion="polite" style={{ color: theme.text }}>{notice}</Text> : null}
        {!busy && !error && managed === null ? <Text style={{ color: theme.textMuted }}>Only Esogram administrators and moderators can create and manage characters.</Text> : null}


        {managed !== null && effectiveTab === 'posts' ? sectionChips(POSTS_SECTIONS, postsSection, goPosts) : null}
        {managed !== null && effectiveTab === 'create' && (createSection === 'character' || createSection === 'compose') ? sectionChips(CREATE_SECTIONS, createSection, (key) => goCreate(key)) : null}

  </>;

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}>
      {staffPosts ? <View style={[styles.content, { maxWidth: contentMax, paddingHorizontal: gutter, paddingTop: gutter, paddingBottom: 12 }]}>
        {header}
      </View> : null}
      {managed !== null && postsVisited ? <AiCharacterPostBrowser
        visible={staffPosts} uploadPanel={uploadPanel} revision={postsRevision} jump={postsJump}
        onLeave={() => goBack('/studio')}
        onCompose={(id, schedule) => {
          setActor(id);
          setOpen(null);
          setReplies(null);
          resetComposer();
          setScheduleEnabled(schedule);
          goCreate('compose');
        }}
        onReplies={inspect}
      /> : null}
      {!staffPosts ? <ScrollView ref={scroll} keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, { maxWidth: contentMax, padding: gutter, paddingBottom: safeBottom + gutter + (managed !== null ? 76 : 0) }]}>
        {!isImportScreen ? header : null}

        {effectiveTab === 'home' && managed !== null && (
          <>
            <View style={styles.dashboardHero}>
              <View style={styles.dashboardHeroTop}>
                <View style={styles.dashboardEyebrow}><Ionicons name="sparkles" size={13} color="#FDE68A" /><Text style={styles.dashboardEyebrowText}>ESOGRAM · AI STUDIO</Text></View>
                <View style={styles.dashboardLive}><View style={styles.dashboardLiveDot} /><Text style={styles.dashboardLiveText}>CONTROL CENTER</Text></View>
              </View>
              <Text style={styles.dashboardHeroTitle}>Your creative world,</Text>
              <Text style={styles.dashboardHeroTitleAccent}>all in one place.</Text>
              <Text style={styles.dashboardHeroCopy}>Manage characters, organise content and keep your publishing on track.</Text>
              <Pressable accessibilityRole="button" onPress={() => goCreate('character')} style={styles.dashboardPrimaryAction}>
                <Ionicons name="add" size={19} color="#25133F" /><Text style={styles.dashboardPrimaryActionText}>Create a character</Text><Ionicons name="arrow-forward" size={16} color="#25133F" />
              </Pressable>
              <View pointerEvents="none" style={styles.dashboardOrbOne} /><View pointerEvents="none" style={styles.dashboardOrbTwo} />
            </View>
            <View style={styles.dashboardQuickActions}>
              <Pressable accessibilityRole="button" onPress={() => goCreate('compose')} style={[styles.dashboardQuickCard, { backgroundColor: '#29204B' }]}>
                <View style={[styles.dashboardQuickIcon, { backgroundColor: '#A78BFA' }]}><Ionicons name="create-outline" size={19} color="#21143D" /></View>
                <Text style={styles.dashboardQuickTitle}>New post</Text><Text style={styles.dashboardQuickCopy}>Create content</Text>
              </Pressable>
              <Pressable accessibilityRole="button" disabled={!syncable.length} onPress={syncAllInstagram} style={[styles.dashboardQuickCard, { backgroundColor: '#123D46', opacity: syncable.length ? 1 : 0.55 }]}>
                <View style={[styles.dashboardQuickIcon, { backgroundColor: '#67E8D2' }]}><Ionicons name="sync-outline" size={19} color="#10343B" /></View>
                <Text style={styles.dashboardQuickTitle}>Sync Instagram</Text><Text style={styles.dashboardQuickCopy}>{syncable.length ? `${syncable.length} connected` : 'No linked accounts'}</Text>
              </Pressable>
            </View>
            <View style={styles.dashboardSectionHead}><Text style={[styles.dashboardSectionTitle, { color: theme.text }]}>Studio overview</Text><Text style={styles.dashboardSectionCaption}>LIVE COUNTS</Text></View>
            <View style={styles.statsGrid}>
              <Pressable accessibilityRole="button" accessibilityLabel={`${activeCount} active AI characters, ${pausedCount} paused`} onPress={() => goTab('characters')} style={[styles.statCard, styles.dashboardStatCard, { backgroundColor: '#30204F', borderColor: '#5B3D83' }]}>
                <View style={[styles.dashboardStatIcon, { backgroundColor: '#C4B5FD' }]}><Ionicons name="people" size={17} color="#30204F" /></View>
                <Text style={[styles.statValue, { color: '#E9D5FF' }]}>{activeCount}</Text><Text style={[styles.statLabel, { color: '#FFFFFF' }]}>Active AI</Text><Text style={[styles.statSub, { color: '#D6C8E8' }]}>{managed.length} total · {pausedCount} paused</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={`${totalPosts} total posts`} onPress={() => goPosts('posts')} style={[styles.statCard, styles.dashboardStatCard, { backgroundColor: '#153D4C', borderColor: '#286477' }]}>
                <View style={[styles.dashboardStatIcon, { backgroundColor: '#7DD3FC' }]}><Ionicons name="images" size={17} color="#153D4C" /></View>
                <Text style={[styles.statValue, { color: '#BAE6FD' }]}>{totalPosts}</Text><Text style={[styles.statLabel, { color: '#FFFFFF' }]}>Total posts</Text><Text style={[styles.statSub, { color: '#C3DFE8' }]}>Published on Esogram</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={`${scheduled.length} scheduled posts`} onPress={() => goPosts('schedule')} style={[styles.statCard, styles.dashboardStatCard, { backgroundColor: '#49351D', borderColor: '#80602F' }]}>
                <View style={[styles.dashboardStatIcon, { backgroundColor: '#FCD34D' }]}><Ionicons name="calendar" size={17} color="#49351D" /></View>
                <Text style={[styles.statValue, { color: '#FDE68A' }]}>{scheduled.length}</Text><Text style={[styles.statLabel, { color: '#FFFFFF' }]}>Scheduled</Text><Text style={[styles.statSub, { color: '#F2DFC0' }]}>In the publish queue</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={importErrors.length ? `${importErrors.length} characters need Instagram sync attention` : `${linkedCount} characters linked to Instagram`} onPress={() => goTab('characters')} style={[styles.statCard, styles.dashboardStatCard, { borderColor: importErrors.length ? '#B45353' : '#27644D', backgroundColor: importErrors.length ? '#4A252D' : '#173E32' }]}>
                <View style={[styles.dashboardStatIcon, { backgroundColor: importErrors.length ? '#FDA4AF' : '#86EFAC' }]}><Ionicons name={importErrors.length ? 'alert-circle' : 'link'} size={17} color="#173E32" /></View>
                <Text style={[styles.statValue, { color: importErrors.length ? '#FECDD3' : '#BBF7D0' }]}>{importErrors.length ? importErrors.length : linkedCount}</Text><Text style={[styles.statLabel, { color: '#FFFFFF' }]}>{importErrors.length ? 'Import issues' : 'Instagram linked'}</Text><Text style={[styles.statSub, { color: '#C8E7D7' }]}>{importErrors.length ? 'Check credits or cookies' : `${managed.length} characters`}</Text>
              </Pressable>
            </View>

            {importErrors.length ? (
              <View style={box}>
                <Text style={[styles.heading, { color: theme.text }]}>Needs attention</Text>
                {importErrors.map((character) => (
                  <View key={character.id} style={[styles.attentionRow, { borderColor: theme.border }]}>
                    <View style={styles.grow}>
                      <Text style={{ color: theme.text, fontWeight: '600' }}>{character.name}</Text>
                      <Text style={{ color: theme.danger }} numberOfLines={2}>{character.instagram_last_error}</Text>
                    </View>
                    {button('Open', () => {
                      setCharacterSearch(character.handle || character.name);
                      setClosedSearchLetters({});
                      goTab('characters');
                    })}
                  </View>
                ))}
              </View>
            ) : null}

            {adminFollow ? (
              <View style={box}>
                <Pressable accessibilityRole="button" accessibilityState={{ expanded: adminFollowOpen }}
                  accessibilityLabel="Admin follow check"
                  onPress={() => setAdminFollowOpen((value) => !value)}
                  style={[styles.accordionHead, { minHeight: 48 }]}>
                  <View style={styles.grow}>
                    <Text style={[styles.heading, { color: theme.text }]}>Admin follow check</Text>
                    <Text style={{ color: theme.textMuted }}>
                      {adminFollow.admin
                        ? `${adminFollow.following}/${adminFollow.total} following${adminFollow.missing.length ? ` · ${adminFollow.missing.length} missing` : ' · all good'}`
                        : 'No verified Admin profile linked'}
                    </Text>
                  </View>
                  <Ionicons name={adminFollowOpen ? 'chevron-down' : 'chevron-forward'} size={20} color={theme.textMuted} />
                </Pressable>
                {adminFollowOpen ? adminFollow.admin ? (
                  <>
                    <Text style={{ color: theme.text }}>Total AI characters {adminFollow.total} / Following Admin {adminFollow.following}</Text>
                    <Text style={{ color: theme.textMuted }}>@{adminFollow.admin.username}</Text>
                    {(Array.isArray(adminFollow.missing) ? adminFollow.missing : []).map((character) => (
                      <View key={character.id} style={styles.actions}>
                        <Text style={{ color: theme.text }}>{character.name} (@{character.handle})</Text>
                        {character.blocked
                          ? <Text style={{ color: theme.textMuted }}>Blocked</Text>
                          : button('Fix', () => void perform(async () => {
                            setAdminFollow(await aiCharacters.fixAdminFollow(character.id));
                          }))}
                      </View>
                    ))}
                  </>
                ) : <Text style={{ color: theme.textMuted }}>No verified Admin profile is linked.</Text> : null}
              </View>
            ) : null}
          </>
        )}

        {effectiveTab === 'characters' && managed !== null && (
          <>
            <View style={styles.row}>
              <View style={styles.grow}>
                <Text style={[styles.heading, { color: theme.text }]}>Your characters</Text>
                <Text style={{ color: theme.textMuted }}>Manage profiles, publishing and Instagram connections.</Text>
              </View>
              <Text style={{ color: theme.ai, fontWeight: '800' }}>{managed.length} total</Text>
            </View>
            <View style={styles.statsGrid}>
              <View style={[styles.statCard, { borderColor: theme.border, backgroundColor: theme.surface }]}>
                <Text style={[styles.statValue, { color: theme.ai }]}>{activeCount}</Text>
                <Text style={[styles.statLabel, { color: theme.text }]}>Active</Text>
              </View>
              <View style={[styles.statCard, { borderColor: theme.border, backgroundColor: theme.surface }]}>
                <Text style={[styles.statValue, { color: theme.text }]}>{pausedCount}</Text>
                <Text style={[styles.statLabel, { color: theme.text }]}>Paused</Text>
              </View>
              <View style={[styles.statCard, { borderColor: theme.border, backgroundColor: theme.surface }]}>
                <Text style={[styles.statValue, { color: theme.text }]}>{linkedCount}</Text>
                <Text style={[styles.statLabel, { color: theme.text }]}>Instagram linked</Text>
              </View>
              <View style={[styles.statCard, { borderColor: importErrors.length ? theme.danger : theme.border, backgroundColor: theme.surface }]}>
                <Text style={[styles.statValue, { color: importErrors.length ? theme.danger : theme.text }]}>{importErrors.length}</Text>
                <Text style={[styles.statLabel, { color: theme.text }]}>Needs attention</Text>
              </View>
            </View>
            {input('Search by name or username', characterSearch, (value) => {
              setCharacterSearch(value);
              setClosedSearchLetters({});
            }, 100, false, 'Search character profiles')}
            {!managed.length ? <Text style={{ color: theme.textMuted }}>No characters yet. Open Create to add one or import an Instagram profile.</Text> : null}
            {managed.length > 0 && !characterFolders.length ? <Text style={{ color: theme.textMuted }}>No character profiles match your search.</Text> : null}
            {characterFolders.map((folder) => {
              const searchActive = Boolean(characterSearch.trim());
              const expanded = isCharacterFolderOpen(folder.letter, openLetter, searchActive, closedSearchLetters);
              const count = folder.profiles.length;
              const countLabel = `${count} ${count === 1 ? 'profile' : 'profiles'}`;
              return (
                <View key={folder.letter} style={box}>
                  <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
                    accessibilityLabel={`${folder.letter} folder, ${countLabel}`}
                    onPress={() => {
                      if (searchActive) {
                        setClosedSearchLetters((current) => ({ ...current, [folder.letter]: !current[folder.letter] }));
                      } else {
                        setOpenLetter((current) => toggleOpenCharacterFolder(current, folder.letter));
                      }
                    }}
                    style={styles.folderRow}>
                    <Ionicons name={expanded ? 'folder-open-outline' : 'folder-outline'} size={22} color={theme.ai} />
                    <Text style={[styles.folderLabel, { color: theme.text }]}>{`${folder.letter}  •  ${countLabel}`}</Text>
                    <Ionicons name={expanded ? 'chevron-down' : 'chevron-forward'} size={20} color={theme.textMuted} />
                  </Pressable>
                  {expanded ? folder.profiles.map((character) => {
                    const detailsOpen = Boolean(openDetails[character.id]);
                    const instagramLinked = Boolean(character.instagram_username);
                    return (
                      <View key={character.id} style={[box, styles.profileCard, { borderColor: theme.border, backgroundColor: theme.surface }]}>
                        <View style={styles.profileHead}>
                          {character.avatar_url
                            ? <Image source={{ uri: character.avatar_url }} accessibilityLabel={`${character.name} profile photo`} style={styles.avatar} />
                            : <View style={[styles.avatar, styles.avatarFallback, { backgroundColor: theme.aiSurface }]}><Text style={{ color: theme.ai, fontWeight: '800' }}>{String(character.name || character.handle || '?').slice(0, 1).toUpperCase()}</Text></View>}
                          <View style={styles.grow}>
                            <Text style={[styles.heading, { color: theme.text }]}>{character.name}</Text>
                            <Text style={{ color: theme.textMuted }}>@{character.handle} · {character.post_count ?? 0} {(character.post_count ?? 0) === 1 ? 'post' : 'posts'}</Text>
                            <Text style={{ color: character.active ? theme.ai : theme.danger, fontWeight: '700' }}>
                              {character.active ? 'Active' : 'Paused'}{instagramLinked ? ` · Instagram @${character.instagram_username}` : ''}
                            </Text>
                          </View>
                        </View>
                        {character.instagram_last_error ? (
                          <Text style={{ color: theme.danger }} numberOfLines={2}>Instagram: {character.instagram_last_error}</Text>
                        ) : null}
                        <View style={styles.actions}>
                          {button('View posts', () => chooseFilter(character.id))}
                          {character.active ? button('Write post', () => {
                            setActor(character.id);
                            setOpen(null);
                            setReplies(null);
                            resetComposer();
                            goCreate('compose');
                          }) : null}
                          {button(character.active ? 'Pause' : 'Resume', () => void perform(async () => {
                            await aiCharacters.setActive(character.id, !character.active);
                            if (actor === character.id) resetComposer();
                            if (open?.character_id === character.id) { setOpen(null); setReplies(null); }
                            const nextFilter = filter === character.id && character.active ? '' : filter;
                            setFilter(nextFilter);
                            await load(nextFilter);
                            setPostsRevision((value) => value + 1);
                            setNotice(`${character.name} is now ${character.active ? 'paused' : 'active'}.`);
                          }))}
                          {instagramLinked ? button('Sync now', () => void perform(async () => {
                            const result = await aiCharacters.syncInstagram(character.id).catch(async (problem) => {
                              await load(filter);
                              throw problem;
                            });
                            await load(filter);
                            setPostsRevision((value) => value + 1);
                            setNotice(`@${result.username}: ${result.imported} new ${result.imported === 1 ? 'post' : 'posts'} scheduled automatically${result.skipped ? `, ${result.skipped} skipped` : ''}${result.failed ? `, ${result.failed} failed` : ''}.`);
                          }), !character.active) : null}
                          {button(detailsOpen ? 'Hide details' : 'More details', () => setOpenDetails((current) => ({ ...current, [character.id]: !current[character.id] })))}
                        </View>
                        {detailsOpen ? (
                          <View style={[styles.details, { borderTopColor: theme.border }]}>
                            {character.bio ? <Text style={{ color: theme.text }}>{character.bio}</Text> : null}
                            <Text style={{ color: theme.textMuted }}>Following {character.ai_following ?? 0} AI {character.ai_following === 1 ? 'character' : 'characters'}</Text>
                            {button(character.ai_auto_follow ? 'Pause auto-follow' : 'Resume auto-follow', () => void perform(async () => {
                              await aiCharacters.setAutoFollow(character.id, !character.ai_auto_follow);
                              await load(filter);
                            }))}
                            <Text style={{ color: theme.text, fontWeight: '600' }}>Automatic comments</Text>
                            <View style={styles.actions}>
                              {(['low', 'medium', 'high'] as const).map((frequency) => (
                                <View key={frequency}>{button(frequency[0].toUpperCase() + frequency.slice(1), () => void perform(async () => {
                                  await aiCharacters.setCommentSettings(character.id, frequency, Boolean(character.commenting_paused));
                                  await load(filter);
                                }), false, (character.comment_frequency ?? 'medium') === frequency)}</View>
                              ))}
                              {button(character.commenting_paused ? 'Resume comments' : 'Pause comments', () => void perform(async () => {
                                await aiCharacters.setCommentSettings(character.id, character.comment_frequency ?? 'medium', !character.commenting_paused);
                                await load(filter);
                              }))}
                              {button(commentLog?.characterId === character.id ? 'Close comments' : 'Recent comments', () => void perform(async () => {
                                if (commentLog?.characterId === character.id) { setCommentLog(null); return; }
                                const { comments } = await aiCharacters.commentLog(character.id);
                                setCommentLog({ characterId: character.id, comments });
                              }))}
                            </View>
                            {commentLog?.characterId === character.id ? (
                              <View>
                                {!commentLog.comments.length ? <Text style={{ color: theme.textMuted }}>No recent comments.</Text> : null}
                                {commentLog.comments.map((comment) => (
                                  <View key={comment.id} style={box}>
                                    <Text style={{ color: theme.text }}>{comment.body}</Text>
                                    <Text style={{ color: theme.textMuted }}>{new Date(comment.created_at).toLocaleString()}</Text>
                                    {button('Delete comment', () => void perform(async () => {
                                      if (!await confirm({ title: 'Delete this comment?', message: 'This comment will be removed from the post.', confirmLabel: 'Delete', destructive: true })) return;
                                      await aiCharacters.removeReply(comment.id);
                                      setCommentLog((current) => current && { ...current, comments: current.comments.filter((row) => row.id !== comment.id) });
                                    }), false, false, true)}
                                  </View>
                                ))}
                              </View>
                            ) : null}
                            {character.instagram_username ? (
                              <>
                                <Text style={{ color: theme.text, fontWeight: '600' }}>{`Instagram @${character.instagram_username} · auto-sync on`}</Text>
                                <Text style={{ color: theme.textMuted }}>
                                  {character.instagram_initial_count != null
                                    ? `Initial fetch ${character.instagram_initial_count}/30 done`
                                    : character.instagram_last_synced_at ? 'Existing imports retained' : `Initial fetch ${character.instagram_progress ?? 0}/30`}
                                  {'\n'}Last sync: {character.instagram_last_synced_at ? new Date(character.instagram_last_synced_at).toLocaleString() : '—'}
                                  {'\n'}Next sync: {character.instagram_next_sync ? new Date(character.instagram_next_sync).toLocaleString() : character.active ? 'Next check' : 'Paused'}
                                  {'\n'}New posts found: {character.instagram_new_count ?? 0}
                                  {'\n'}New public posts are fetched automatically and scheduled one post per day.
                                </Text>
                                {character.instagram_last_error ? <Text style={{ color: theme.danger }}>{character.instagram_last_error}</Text> : null}
                                <View style={styles.actions}>
                                  {button('Copy link', () => void (async () => {
                                    const url = `https://www.instagram.com/${character.instagram_username}/`;
                                    await Clipboard.setStringAsync(url);
                                    setNotice(`Copied ${url}`);
                                  })())}
                                  {button('Disconnect Instagram', () => void perform(async () => {
                                    if (!await confirm({
                                      title: `Disconnect @${character.instagram_username}?`,
                                      message: 'New Instagram posts will stop scheduling for this character. Posts already scheduled or published stay on Esogram.',
                                      confirmLabel: 'Disconnect', destructive: true,
                                    })) return;
                                    await aiCharacters.disconnectInstagram(character.id);
                                    await load(filter);
                                    setPostsRevision((value) => value + 1);
                                    setNotice(`${character.name} is no longer connected to Instagram.`);
                                  }), false, false, true)}
                                </View>
                              </>
                            ) : (
                              <>
                                <Text style={{ color: theme.textMuted }}>Instagram: not connected. Connect a public profile to fetch and schedule new posts automatically, one post per day.</Text>
                                {input('Instagram profile link', connectUrls[character.id] ?? '', (value) => setConnectUrls((current) => ({ ...current, [character.id]: value })), 300)}
                                {button('Connect Instagram', () => void perform(async () => {
                                  if (!await confirm({
                                    title: `Connect ${character.name} to Instagram?`,
                                    message: 'Confirm that you own this profile or have permission to connect its public content. Esogram will fetch new public posts and schedule them automatically, one post per day.',
                                    confirmLabel: 'Connect',
                                  })) return;
                                  const result = await aiCharacters.connectInstagram(character.id, (connectUrls[character.id] ?? '').trim(), true);
                                  setConnectUrls((current) => { const next = { ...current }; delete next[character.id]; return next; });
                                  await load(filter);
                                  setNotice(`${character.name} is connected to @${result.profile?.username ?? character.instagram_username}. New public posts will schedule automatically, one post per day.`);
                                }), !(connectUrls[character.id] ?? '').trim())}
                              </>
                            )}
                            {isStaff ? button('Delete profile', () => deleteProfile(character), false, false, true) : null}
                          </View>
                        ) : null}
                      </View>
                    );
                  }) : null}
                </View>
              );
            })}
          </>
        )}

        {effectiveTab === 'create' && managed !== null && (
          <>
            {createSection === 'import-progress' && (
              <View style={{ flex: 1, minHeight: 650, marginHorizontal: -gutter, marginTop: -gutter, paddingHorizontal: gutter + 4, paddingTop: 12, paddingBottom: 28, backgroundColor: '#070511', gap: 18 }}>
                <View style={styles.row}>
                  <Pressable accessibilityRole="button" accessibilityLabel="Back to import form" onPress={() => goCreate('character')} style={{ width: 42, height: 42, justifyContent: 'center' }}>
                    <Ionicons name="chevron-back" size={28} color="#FFFFFF" />
                  </Pressable>
                  <Text style={{ color: '#FFFFFF', fontSize: 20, fontWeight: '800', flex: 1, textAlign: 'center', marginRight: 42 }}>Import Progress</Text>
                </View>
                <View style={{ height: 190, justifyContent: 'center', alignItems: 'center', overflow: 'hidden' }}>
                  <View style={{ position: 'absolute', width: '130%', height: 90, borderRadius: 100, backgroundColor: '#24105A', opacity: 0.75, transform: [{ rotate: '-8deg' }] }} />
                  <View style={{ width: 142, height: 142, borderRadius: 71, borderWidth: 9, borderColor: '#3A176D', borderTopColor: '#E13BFF', borderRightColor: '#A52BEE', alignItems: 'center', justifyContent: 'center', backgroundColor: '#0C0820' }}>
                    {busy ? <ActivityIndicator size="large" color="#E13BFF" /> : <Ionicons name="cloud-download-outline" size={48} color="#E13BFF" />}
                    <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '700', marginTop: 5 }}>{importJob ? `Page ${importJob.page}` : 'Preparing'}</Text>
                  </View>
                </View>
                <View style={{ alignItems: 'center', gap: 6 }}>
                  <Text style={{ color: '#FFFFFF', fontSize: 20, fontWeight: '800' }}>
                    {busy ? 'Importing Instagram media…' : 'Import paused'}
                  </Text>
                  <Text style={{ color: '#C8B8E9', fontSize: 14, textAlign: 'center' }}>
                    {importJob ? `@${importJob.username} · ${importJob.imported} imported` : 'Connecting to the public profile'}
                  </Text>
                </View>
                <View style={{ backgroundColor: '#130D2B', borderColor: '#3A2365', borderWidth: 1, borderRadius: 18, padding: 16, gap: 12 }}>
                  <View style={styles.row}>
                    <Ionicons name="logo-instagram" size={21} color="#D94BFF" />
                    <Text style={{ color: '#FFFFFF', fontWeight: '700', flex: 1 }}>Importing from Instagram</Text>
                    <Text style={{ color: '#C9B5FF', fontSize: 12 }}>{importJob?.status ?? 'starting'}</Text>
                  </View>
                  {importJob ? (
                    <>
                      <View style={styles.row}>
                        <Text style={{ color: '#FFFFFF', fontSize: 27, fontWeight: '900' }}>{importJob.imported}</Text>
                        <Text style={{ color: '#B9A9D6', flex: 1 }}>posts imported</Text>
                        <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>{importJob.seen} reviewed</Text>
                      </View>
                      <View style={{ height: 7, borderRadius: 5, backgroundColor: '#30204E', overflow: 'hidden' }}>
                        <View style={{ height: 7, width: `${Math.min(100, importJob.seen ? (importJob.imported / importJob.seen) * 100 : 0)}%`, backgroundColor: '#C23BFF', borderRadius: 5 }} />
                      </View>
                      <Text style={{ color: '#C9B8E6', fontSize: 13, lineHeight: 20 }}>
                        {`${importJob.photos} photos · ${importJob.carousels} carousels\n${importJob.videos} videos · ${importJob.reels} Reels\nProfile picture: ${importJob.avatarImported ? 'saved' : 'not available'} · ${importJob.skipped} unavailable · ${importJob.failed} failed`}
                      </Text>
                    </>
                  ) : <Text style={{ color: '#C9B8E6' }}>Starting your import…</Text>}
                </View>
                {importBatch && importBatch.length > 1 ? (
                  <View style={{ backgroundColor: '#130D2B', borderColor: '#3A2365', borderWidth: 1, borderRadius: 18, padding: 14, gap: 8 }}>
                    <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>{`Profiles · ${importBatch.filter((item) => item.status === 'completed').length} of ${importBatch.length} complete`}</Text>
                    {importBatch.map((item, index) => (
                      <View key={`${item.username}-progress-${index}`} style={styles.row}>
                        <Ionicons name={item.status === 'completed' ? 'checkmark-circle' : item.status === 'failed' ? 'alert-circle' : 'ellipse-outline'} size={18} color={item.status === 'completed' ? '#35E68B' : item.status === 'failed' ? '#FF6B8A' : '#C13BFF'} />
                        <Text style={{ color: '#E9DFFF', flex: 1 }}>{`@${item.username}`}</Text>
                        <Text style={{ color: item.status === 'failed' ? '#FF8DA5' : '#BDA9DA', fontSize: 12 }}>{item.status}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}
                {importJob?.resolverError ? <Text style={{ color: '#FF8DA5', textAlign: 'center' }}>{importJob.resolverError}</Text> : null}
                {importJob?.unavailable?.length ? <Text style={{ color: '#C9B8E6', fontSize: 12, textAlign: 'center' }}>{`${importJob.unavailable.length} items unavailable: ${importJob.unavailable.slice(0, 3).map((item) => item.reason.replace(/_/g, ' ')).join(', ')}`}</Text> : null}
                <View style={{ marginTop: 'auto', gap: 10 }}>
                  {!busy ? (
                    <Pressable accessibilityRole="button" disabled={!(importJob?.status === 'running' || importBatch?.some((item) => item.status === 'running' || item.status === 'pending'))} onPress={() => void perform(importInstagramProfile)} style={{ minHeight: 54, borderRadius: 16, backgroundColor: '#6E20E8', alignItems: 'center', justifyContent: 'center', opacity: importJob?.status === 'running' || importBatch?.some((item) => item.status === 'running' || item.status === 'pending') ? 1 : 0.45 }}>
                      <Text style={{ color: '#FFFFFF', fontSize: 16, fontWeight: '800' }}>Continue Import</Text>
                    </Pressable>
                  ) : <Text style={{ color: '#BDA9DA', textAlign: 'center' }}>Keep Esogram open while this import is running.</Text>}
                  <Pressable accessibilityRole="button" onPress={() => goCreate('character')} style={{ minHeight: 52, borderRadius: 16, borderWidth: 1.5, borderColor: '#8E32E9', alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>Back to Import</Text>
                  </Pressable>
                </View>
              </View>
            )}
            {createSection === 'import-success' && (
              <View style={{ flex: 1, minHeight: 650, marginHorizontal: -gutter, marginTop: -gutter, paddingHorizontal: gutter + 4, paddingTop: 34, paddingBottom: 28, backgroundColor: '#070511', alignItems: 'center', justifyContent: 'center', gap: 18 }}>
                <View style={{ width: 142, height: 142, borderRadius: 71, borderWidth: 8, borderColor: '#28E88B', backgroundColor: '#0B2C27', alignItems: 'center', justifyContent: 'center', shadowColor: '#21F58B', shadowOpacity: 0.35, shadowRadius: 22 }}>
                  <Ionicons name="checkmark" size={76} color="#48F49D" />
                </View>
                <Text style={{ color: '#FFFFFF', fontSize: 25, fontWeight: '900', textAlign: 'center' }}>Import Successful!</Text>
                <Text style={{ color: '#CBBCE7', textAlign: 'center', fontSize: 15, lineHeight: 23, maxWidth: 310 }}>
                  {importBatch && importBatch.length > 1
                    ? `${importBatch.filter((item) => item.status === 'completed').length} of ${importBatch.length} profiles were imported. Their available content has been added to Esogram.`
                    : `Public content from @${importJob?.username ?? instagramProfile?.username ?? 'Instagram'} has been added to Esogram.`}
                </Text>
                <View style={{ width: '100%', backgroundColor: '#130D2B', borderColor: '#3A2365', borderWidth: 1, borderRadius: 18, padding: 12, gap: 10 }}>
                  <View style={styles.row}>
                    {instagramProfile?.avatar
                      ? <Image source={{ uri: instagramProfile.avatar }} accessibilityLabel="Imported Instagram profile" style={{ width: 72, height: 72, borderRadius: 14 }} />
                      : <View style={{ width: 72, height: 72, borderRadius: 14, backgroundColor: '#2A1650', alignItems: 'center', justifyContent: 'center' }}><Ionicons name="logo-instagram" size={28} color="#D94BFF" /></View>}
                    <View style={styles.grow}>
                      <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 16 }}>{instagramProfile?.fullName || instagramProfile?.username || importJob?.username || 'Imported profile'}</Text>
                      <Text style={{ color: '#BBA9D9', marginTop: 4 }}>{`@${instagramProfile?.username || importJob?.username || 'Instagram'}`}</Text>
                      <Text style={{ color: '#BBA9D9', fontSize: 12, marginTop: 5 }}>Saved to Esogram</Text>
                    </View>
                  </View>
                  {importJob ? (
                    <View style={{ borderTopWidth: 1, borderTopColor: '#3A2365', paddingTop: 10, gap: 7 }}>
                      <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>Imported content</Text>
                      <Text style={{ color: '#CBBCE7', fontSize: 13 }}>{`${importJob.photos} photos · ${importJob.carousels} carousels · ${importJob.videos} videos · ${importJob.reels} Reels`}</Text>
                      <Text style={{ color: '#CBBCE7', fontSize: 13 }}>{`${importJob.skipped} unavailable · ${importJob.failed} failed`}</Text>
                    </View>
                  ) : null}
                </View>
                {importResolver && !importResolver.apify && !importResolver.galleryDl && !importResolver.instaloader ? (
                  <Text style={{ color: '#CBBCE7', fontSize: 12, textAlign: 'center' }}>Some video files and full carousel slides may not be available with the configured import provider.</Text>
                ) : null}
                <View style={{ width: '100%', gap: 10, marginTop: 8 }}>
                  <Pressable accessibilityRole="button" onPress={() => goPosts('posts')} style={{ minHeight: 54, borderRadius: 16, backgroundColor: '#8C1DEB', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 9 }}>
                    <Ionicons name="albums-outline" size={20} color="#FFFFFF" />
                    <Text style={{ color: '#FFFFFF', fontSize: 16, fontWeight: '800' }}>View Posts</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" onPress={() => goCreate('character')} style={{ minHeight: 52, borderRadius: 16, borderWidth: 1.5, borderColor: '#8E32E9', alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>Done</Text>
                  </Pressable>
                </View>
              </View>
            )}
            {createSection === 'character' && (
              <>
                <LinearGradient colors={[theme.gradientPurple, theme.gradientPink, theme.gradientOrange]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.heroCard}>
                  <View style={[styles.heroChip, { backgroundColor: theme.overlayFill }]}>
                    <Ionicons name="sparkles" size={13} color={theme.overlayText} />
                    <Text style={[styles.heroChipText, { color: theme.overlayText }]}>AI STUDIO · CREATE</Text>
                  </View>
                  <Text style={[styles.heroTitle, { color: theme.overlayText }]}>Create & Import</Text>
                  <Text style={[styles.heroCopy, { color: theme.overlayText }]}>Build a character, import a public Instagram profile, or schedule a batch of posts.</Text>
                </LinearGradient>

                <View style={[styles.colorCard, { backgroundColor: theme.aiSurface, borderColor: theme.ai }]}>
                  <View style={styles.row}>
                    <IconTile name="person-add-outline" colors={[theme.gradientPurple, theme.gradientPink]} />
                    <View style={styles.grow}>
                      <Text style={[styles.heading, { color: theme.text }]}>Create a character</Text>
                      <Text style={{ color: theme.textMuted }}>Create up to 50 characters. Review each draft before publishing.</Text>
                    </View>
                  </View>
                  {input('Character name', name, setName, 60)}
                  {input('Character handle', handle, setHandle, 30)}
                  {input('Describe the character', concept, setConcept, 3000, true)}
                  {button('Generate bio', () => void perform(async () => {
                    setBio((await aiCharacters.draft({ kind: 'bio', name, brief: concept })).draft);
                  }), !name.trim() || !concept.trim())}
                  {input('Profile bio', bio, setBio, 240, true)}
                  {photoPicker('profile photo', avatar, setAvatar)}
                  {!importedCharacterId ? button('Create character', () => void perform(async () => {
                    const { character } = await aiCharacters.create({ name, handle, bio }, avatar);
                    setName(''); setBio(''); setHandle(''); setConcept(''); setAvatar(null);
                    setActor(character.id);
                    resetComposer();
                    setCharacterSearch('');
                    setClosedSearchLetters({});
                    await load(filter);
                    setPostsRevision((value) => value + 1);
                    setNotice('Character created.');
                    goTab('characters');
                    setOpenLetter(groupCharacterProfiles([character])[0]?.letter ?? null);
                  }), !name.trim() || !handle.trim() || !bio.trim()) : <Text style={{ color: theme.text }}>{importBatch && importBatch.length > 1 ? 'These characters were created by the profile import. Their imported posts are listed in Posts.' : 'This character was created by the profile import. Its imported posts are listed in Posts.'}</Text>}
                </View>

                <View style={[styles.colorCard, { backgroundColor: theme.earnSurface, borderColor: theme.checkInOrange }]}>
                  <Pressable accessibilityRole="button" accessibilityState={{ expanded: importOpen }}
                    accessibilityLabel="Import Instagram profiles"
                    onPress={() => setImportOpen((value) => !value)}
                    style={styles.row}>
                    <IconTile name="logo-instagram" colors={[theme.gradientOrange, theme.checkInOrange]} />
                    <View style={styles.grow}>
                      <Text style={[styles.heading, { color: theme.text }]}>Import Instagram profiles</Text>
                      <Text style={{ color: theme.textMuted }}>
                        {importJob?.status === 'running' ? `Importing @${importJob.username}…` : 'Up to 5 public profiles'}
                      </Text>
                    </View>
                    <Ionicons name={importOpen ? 'chevron-down' : 'chevron-forward'} size={20} color={theme.textMuted} />
                  </Pressable>
                  {importOpen ? (
                    <View style={{ gap: 12, paddingTop: 12 }}>
                      <Text style={{ color: theme.textMuted }}>Import up to 5 public Instagram profiles at once. Put one link per line. Each profile imports up to 30 recent public posts total: profile picture, photos, carousels, videos and Reels. They are downloaded into Esogram storage and shown on the character profile and Home. Each character stays connected to its profile and new public posts are fetched automatically and scheduled one post per day. Character stories never auto-update with post captions — only text written directly on a story is allowed. Unavailable, deleted or private media is skipped and reported; nothing is generated as a substitute.</Text>
                      {input('Instagram profile links (up to 5)', instagramUrl, (value) => { setInstagramUrl(value); setInstagramProfile(null); setImportJob(null); setImportBatch(null); setImportResolver(null); setImportedCharacterId(''); }, 1500, true)}
                      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: instagramOwnershipConfirmed }} onPress={() => setInstagramOwnershipConfirmed((value) => !value)} style={styles.row}>
                        <Text style={{ color: theme.ai, fontSize: 20 }}>{instagramOwnershipConfirmed ? '☑' : '☐'}</Text>
                        <Text style={[styles.grow, { color: theme.textMuted }]}>I own these accounts or have permission to create their AI representations.</Text>
                      </Pressable>
                      {button(importJob?.status === 'running' || importBatch?.some((item) => item.status === 'running' || item.status === 'pending') ? (busy ? 'Importing…' : 'Continue import') : 'Import public profile', () => void perform(importInstagramProfile), !instagramUrl.trim() || !instagramOwnershipConfirmed)}
                      {importBatch && importBatch.length > 1 ? (
                        <View style={[box, { backgroundColor: theme.background }]}>
                          <Text style={{ color: theme.text, fontWeight: '600' }}>Import queue · {importBatch.filter((item) => item.status === 'completed').length} of {importBatch.length} complete</Text>
                          {importBatch.map((item, index) => (
                            <Text key={`${item.username}-${index}`} accessibilityLiveRegion="polite" style={{ color: item.status === 'failed' ? theme.danger : theme.textMuted }}>
                              {`${index + 1}. @${item.username} · ${item.status}${item.job ? ` · ${item.job.imported} imported of ${item.job.seen} reviewed` : ''}${item.error ? ` · ${item.error}` : ''}`}
                            </Text>
                          ))}
                        </View>
                      ) : null}
                      {importJob ? (
                        <View style={[box, { backgroundColor: theme.background }]}>
                          <Text style={{ color: theme.text, fontWeight: '600' }}>Import progress · @{importJob.username}</Text>
                          {busy && importJob.status === 'running' ? <ActivityIndicator accessibilityLabel="Importing Instagram profile" color={theme.ai} /> : null}
                          <Text accessibilityLiveRegion="polite" style={{ color: theme.textMuted }}>
                            {`Page ${importJob.page} · ${importJob.imported} imported of ${importJob.seen} reviewed\n${importJob.photos} photos · ${importJob.carousels} carousels · ${importJob.videos} videos · ${importJob.reels} Reels\nProfile picture: ${importJob.avatarImported ? 'saved' : 'not available'} · ${importJob.skipped} unavailable · ${importJob.failed} failed`}
                          </Text>
                          {importJob.status === 'completed' ? <Text style={{ color: theme.text }}>Import complete. The imported posts are saved on Esogram and appear in the character profile and Home feed.</Text> : null}
                          {importJob.unavailable?.length ? <Text style={{ color: theme.textMuted }}>{`Unavailable or failed (${importJob.unavailable.length}): ${importJob.unavailable.slice(0, 6).map((item) => `${item.kind}: ${item.reason.replace(/_/g, ' ')}`).join('; ')}${importJob.unavailable.length > 6 ? '…' : ''}`}</Text> : null}
                          {importResolver && !importResolver.apify && !importResolver.galleryDl && !importResolver.instaloader && importJob.status === 'completed' ? <Text style={{ color: theme.textMuted }}>Video files and full carousel slides require the optional APIFY_TOKEN Worker secret. Without it, only photos and other media returned by the profile provider are imported.</Text> : null}
                          {importJob.resolverError ? <Text style={{ color: theme.textMuted }}>{importJob.resolverError}</Text> : null}
                        </View>
                      ) : null}
                      {instagramProfile && (!importBatch || importBatch.length === 1) ? <Text style={{ color: theme.textMuted }}>{importJob?.status === 'completed' ? `Imported @${instagramProfile.username}.` : `Previewing @${instagramProfile.username}.`}</Text> : null}
                    </View>
                  ) : null}
                </View>

                <View style={[styles.colorCard, { backgroundColor: theme.successSoft, borderColor: theme.success }]}>
                  <View style={styles.row}>
                    <IconTile name="logo-google" colors={[theme.success, theme.closeFriend]} />
                    <View style={styles.grow}>
                      <Text style={[styles.heading, { color: theme.text }]}>Google Drive</Text>
                      <Text style={{ color: theme.textMuted }}>
                        {googleDrive.connected ? `Connected · ${googleDrive.email || 'Google account'}` : 'Connect a Drive account to browse character media folders.'}
                      </Text>
                    </View>
                  </View>
                  {googleDrive.connected ? (
                    <>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        {googleDriveParent ? (
                          <Pressable onPress={() => void loadGoogleDriveFolders()} style={{ paddingVertical: 8 }}>
                            <Text style={{ color: theme.ai, fontWeight: '700' }}>‹ All folders</Text>
                          </Pressable>
                        ) : <Text style={{ color: theme.text, fontWeight: '700' }}>My Drive folders</Text>}
                        {googleDriveParent ? <Text style={{ color: theme.textMuted }}> / {googleDriveParent.name}</Text> : null}
                      </View>
                      {googleDriveLoading ? <ActivityIndicator color={theme.ai} /> : (
                        <>
                          {googleDriveFolders.map((folder) => (
                            <Pressable key={folder.id} onPress={() => void loadGoogleDriveFolders(folder.id, folder.name)} style={[styles.row, { minHeight: 44, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border }]}>
                              <Ionicons name="folder-outline" size={20} color={theme.ai} />
                              <Text style={[styles.grow, { color: theme.text }]}>{folder.name}</Text>
                              <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
                            </Pressable>
                          ))}
                          {googleDriveFiles.map((file) => {
                            const isVideo = file.mimeType.startsWith('video/');
                            const isMedia = isVideo || ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimeType.toLowerCase());
                            const isPhotoFile = isMedia && !isVideo;
                            return (
                              <Pressable key={file.id} accessibilityRole={isMedia ? 'button' : undefined} disabled={!isMedia || (googleDriveSelectMode && !isPhotoFile)}
                                accessibilityLabel={isMedia ? (googleDriveSelectMode ? `Select ${file.name}` : `Preview ${file.name}`) : file.name}
                                onPress={() => { if (googleDriveSelectMode) { toggleGoogleDriveSelected(file); return; } setGoogleDrivePreview(file); setGoogleDriveChoosingCharacter(false); }}
                                style={[styles.row, { minHeight: 56, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border }]}>
                                <Ionicons name={isVideo ? 'videocam-outline' : 'image-outline'} size={22} color={theme.textMuted} />
                                <View style={styles.grow}>
                                  <Text style={{ color: theme.text }} numberOfLines={1}>{file.name}</Text>
                                  <Text style={{ color: theme.textMuted, fontSize: 12 }}>{isVideo ? 'Video · Tap to preview and attach' : isMedia ? 'Photo · Tap to preview and attach' : 'Unsupported file'}{file.size ? ` · ${(Number(file.size) / (1024 * 1024)).toFixed(1)} MB` : ''}</Text>
                                </View>
                                {googleDriveSelectMode ? (isPhotoFile ? <Ionicons name={googleDriveSelected.some((item) => item.id === file.id) ? 'checkbox' : 'square-outline'} size={22} color={theme.ai} /> : null) : googleDriveCompletedFileIds.includes(file.id) ? <Ionicons name="checkmark-circle" size={20} color="#16A34A" /> : <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />}
                              </Pressable>
                            );
                          })}
                          {!googleDriveFolders.length && !googleDriveFiles.length ? <Text style={{ color: theme.textMuted }}>No folders, photos or videos found here.</Text> : null}
                        </>
                      )}
                      {button(googleDriveSelectMode ? 'Cancel photo selection' : 'Select multiple photos', () => { setGoogleDriveSelectMode((on) => !on); setGoogleDriveSelected([]); })}
                      {googleDriveSelectMode ? <>
                        <Text style={{ color: theme.textMuted }}>{googleDriveSelected.length} of 10 photos selected. Videos can’t join a carousel.</Text>
                        {button(`Make carousel from ${googleDriveSelected.length} photos`, openGoogleDriveCarousel, googleDriveSelected.length < 2)}
                      </> : null}
                      {button('Refresh', () => void perform(async () => { await loadGoogleDriveFolders(googleDriveParent?.id, googleDriveParent?.name); }))}
                      {button('Disconnect Google Drive', () => void perform(async () => {
                        await aiCharacters.googleDriveDisconnect();
                        await refreshGoogleDrive();
                      }))}
                    </>
                  ) : button('Connect Google Drive', () => void perform(connectGoogleDrive))}
                </View>

                {bulkCharacters.length ? (
                  <View style={[styles.colorCard, { backgroundColor: theme.accentSoft, borderColor: theme.accent }]}>
                    <BulkScheduleCard characters={bulkCharacters} onQueued={refresh} />
                  </View>
                ) : null}
              </>
            )}

            {createSection === 'compose' && (
              <>
                {uploadPanel}
                <View style={box}>
                  <Text style={[styles.heading, { color: theme.text }]}>{open ? `Replying to ${open.author_name}` : 'Write a post'}</Text>
              {open ? (
                <>
                  <Text style={{ color: theme.textMuted }} numberOfLines={3}>{open.body}</Text>
                  {replies?.length ? replies.map((reply) => (
                    <View key={reply.id} style={[box, { backgroundColor: theme.background }]}>
                      {button(reply.author_name, () => chooseFilter(reply.character_id))}
                      <Text style={{ color: theme.text }}>{reply.body}</Text>
                      {button('Delete reply', () => void perform(async () => {
                        if (!await confirm({ title: 'Delete this reply?', message: 'This cannot be undone.', confirmLabel: 'Delete', destructive: true })) return;
                        await aiCharacters.removeReply(reply.id);
                        setReplies((current) => current?.filter((item) => item.id !== reply.id) ?? []);
                      }), false, false, true)}
                    </View>
                  )) : <Text style={{ color: theme.textMuted }}>No replies yet.</Text>}
                  {button('Write a new post instead', () => { setOpen(null); setReplies(null); resetComposer(); })}
                </>
              ) : null}
              <Text style={{ color: theme.textMuted }}>Choose which active character writes this {open ? 'reply' : 'post'}.</Text>
              <View style={styles.actions}>
                {activeActors.map((character) => (
                  <View key={character.id}>{button(`Write as ${character.name}`, () => {
                    setActor(character.id);
                    resetComposer();
                  }, false, actor === character.id)}</View>
                ))}
              </View>
              {selected ? (
                <>
                  {input('What should the AI write about?', brief, setBrief, 600, true)}
                  {button('Generate draft', () => void perform(async () => {
                    const result = await aiCharacters.draft({
                      kind: open ? 'reply' : 'post', characterId: selected.id, postId: open?.id, brief,
                    });
                    setDraft(result.draft);
                  }), !brief.trim())}
                  {!open ? button('Generate and schedule 7 days', () => void perform(generateAndScheduleWeek), false) : null}
                  {!open ? <Text style={{ color: theme.textMuted }}>Generates seven original AI images and captions, one per day, starting at the date and time below. Image generation may take several minutes. They are scheduled on Esogram, not Instagram.</Text> : null}
                  {input(open ? 'Edit reply draft' : 'Edit post draft', draft, setDraft, 500, true)}
                  {!open && <>
                    {button(photos.length ? 'Change post photos' : 'Choose post photos', () => void selectPostPhotos())}
                    {button(video ? 'Change post video' : 'Choose post video', () => void selectPostVideo())}
                    {photos.length > 0 && <ScrollView horizontal accessibilityLabel="Selected post photos">
                      {photos.map((photo, index) => <View key={`${photo.uri}-${index}`} style={styles.selectedPhoto}>
                        <Image source={{ uri: photo.uri }} accessibilityLabel={`Selected photo ${index + 1}`} style={styles.avatarPreview} />
                        {button(`Remove photo ${index + 1}`, () => setPhotos((current) => current.filter((_, i) => i !== index)), false, false, true)}
                      </View>)}
                    </ScrollView>}
                    {video ? <View style={styles.actions}>
                      <Text style={{ color: theme.text }} numberOfLines={1}>Video: {video.fileName}</Text>
                      {button('Remove post video', () => { setVideo(null); setAudioId(''); setAudioName(''); setAudioArtist(''); }, false, false, true)}
                    </View> : null}
                    {video ? <>
                      <Text style={{ color: theme.textMuted }}>Music in this video is added to the Esogram music catalog automatically. Song details are optional.</Text>
                      {input('Song name (optional)', audioName, setAudioName, 160)}
                      {input('Artist (optional)', audioArtist, setAudioArtist, 160)}
                      {input('Existing catalogue track ID (optional)', audioId, setAudioId, 96)}
                    </> : null}
                    <View style={styles.actions}>
                      {button('Post now', () => setScheduleEnabled(false), false, !scheduleEnabled)}
                      {button('Schedule for later', () => setScheduleEnabled(true), false, scheduleEnabled)}
                    </View>
                    {scheduleEnabled ? <>
                      <Text style={{ color: theme.textMuted }}>Use the local date and time on your device (24-hour clock). Posts normally publish within five minutes; paused characters wait until resumed.</Text>
                      {input('Date (YYYY-MM-DD)', scheduleDate, setScheduleDate, 10)}
                      {input('Time (HH:MM)', scheduleTime, setScheduleTime, 5)}
                      {localScheduleToIso(scheduleDate, scheduleTime) ? <Text style={{ color: theme.textMuted }}>
                        {`Scheduled for ${new Date(localScheduleToIso(scheduleDate, scheduleTime)!).toLocaleString()} (${Intl.DateTimeFormat().resolvedOptions().timeZone || 'local time'})`}
                      </Text> : <Text style={{ color: theme.textMuted }}>Enter a valid future date and time.</Text>}
                    </> : null}
                  </>}
                  {button(open ? 'Publish reply' : scheduleEnabled ? 'Schedule post' : 'Publish post', () => {
                    if (busy) return;
                    if (open) {
                      void perform(async () => {
                        await aiCharacters.reply(open.id, selected.id, draft);
                        resetComposer();
                        setNotice('Reply published.');
                        setReplies((await aiCharacters.replies(open.id)).replies);
                      });
                      return;
                    }
                    let when: string | undefined;
                    if (scheduleEnabled) {
                      const iso = localScheduleToIso(scheduleDate, scheduleTime);
                      if (!iso) {
                        setError('Enter a valid future date and time.');
                        return;
                      }
                      when = iso;
                    }
                    // Saved now and uploaded in the background: the composer is
                    // free at once and the same layout stays on screen.
                    enqueueAiPost({
                      characterId: selected.id,
                      characterName: selected.name,
                      body: draft,
                      photos,
                      video,
                      scheduledAt: when ?? null,
                      soundtrack: video && (audioId.trim() || audioName.trim() || audioArtist.trim())
                        ? { audioId, audioName, audioArtist }
                        : undefined,
                      previewUri: photos[0]?.uri ?? null,
                    });
                    resetComposer();
                    setFilter('');
                    setError('');
                    setNotice(when ? 'Post saved and scheduled. It uploads in the background.' : 'Post saved. It uploads in the background.');
                    goPosts('posts');
                  }, open ? !draft.trim() : photos.length === 0 && !video)}
                </>
              ) : <Text style={{ color: theme.textMuted }}>Choose an active character{open ? ' other than the post author' : ''}.</Text>}
                </View>
              </>
            )}
          </>
        )}

        {effectiveTab === 'posts' && managed === null && !busy && (
          <>
            {uploadPanel}
            <Text style={[styles.heading, { color: theme.text }]}>Profiles</Text>
            <View style={styles.actions}>
              {button('All posts', () => chooseFilter(''), false, !filter && !open)}
              {filterCharacters.map((character) => (
                <View key={character.id}>{button(`${character.name}${character.active === 0 || character.active === false ? ' (paused)' : ''}`, () => chooseFilter(character.id), false, filter === character.id)}</View>
              ))}
            </View>
            {characters.filter((character) => character.id === filter).map((character) => (
              <View key={character.id} style={box}>
                <Text style={[styles.heading, { color: theme.text }]}>{character.name}</Text>
                {character.avatar_url ? <Image source={{ uri: character.avatar_url }} accessibilityLabel={`${character.name} profile photo`} style={styles.avatarPreview} /> : null}
                <Text style={{ color: theme.textMuted }}>@{character.handle}</Text>
                <Text style={{ color: theme.text }}>{character.bio}</Text>
              </View>
            ))}
            <Text style={[styles.heading, { color: theme.text }]}>Posts</Text>
            {posts.map((post) => (
              <View key={post.id} style={box}>
                {button(post.author_name, () => chooseFilter(post.character_id))}
                <CharacterPhotos post={post} color={theme.text} border={theme.border} />
                {post.body ? <Text style={{ color: theme.text }}>{post.body}</Text> : null}
                {button(managed !== null ? 'View replies or write a reply' : 'View replies', () => inspect(post))}
                {managed !== null && button('Delete post', () => void perform(async () => {
                  if (!await confirm({ title: 'Delete this post and its replies?', message: 'This cannot be undone.', confirmLabel: 'Delete', destructive: true })) return;
                  await aiCharacters.removePost(post.id);
                  if (open?.id === post.id) { setOpen(null); setReplies(null); resetComposer(); }
                  await load(filter);
                }), false, false, true)}
              </View>
            ))}
            {open && replies ? <View style={box}>
              <Text style={[styles.heading, { color: theme.text }]}>Replies to {open.author_name}</Text>
              {!replies.length ? <Text style={{ color: theme.textMuted }}>No replies yet.</Text> : null}
              {replies.map((reply) => <Text key={reply.id} style={{ color: theme.text }}>{reply.author_name}: {reply.body}</Text>)}
              {button('Close replies', () => { setOpen(null); setReplies(null); })}
            </View> : null}
            {!posts.length && !busy && !error && <Text style={{ color: theme.textMuted }}>No AI posts yet.</Text>}
            {next ? button('Load more posts', () => void perform(async () => {
              const result = await aiCharacters.posts(filter, next);
              setPosts((current) => [...current, ...result.posts]);
              setNext(result.next);
            })) : null}
          </>
        )}

        {effectiveTab === 'posts' && postsSection === 'highlights' && managed !== null && (
          <>
            <View style={styles.row}>
              <Text style={[styles.heading, { color: theme.text, flex: 1 }]}>Instagram Highlights</Text>
              {button('Check all', checkAllHighlightCharacters)}
            </View>
            <Text style={{ color: theme.textMuted }}>
              Only original Instagram story items dated 2026-10-01 or newer are fetched and published. Items without a date stay held as Unknown date and are never published. Paused or deleted characters are skipped.
            </Text>
            {highlightRemoved > 0 ? <Text style={{ color: theme.text }}>{`Pre-2026 items removed from Esogram highlights: ${highlightRemoved}`}</Text> : null}
            {!highlightFolders.length && !busy ? <Text style={{ color: theme.textMuted }}>No AI characters yet.</Text> : null}
            {highlightLetters.map((letter) => {
              const members = highlightFolders.filter((character) => {
                const first = character.name.trim().slice(0, 1).toUpperCase();
                return (/[A-Z]/.test(first) ? first : '#') === letter;
              });
              const closed = Boolean(closedLetters[letter]);
              return (
                <View key={letter} style={box}>
                  <Pressable accessibilityRole="button" accessibilityLabel={`${letter} folder`} onPress={() => setClosedLetters((current) => ({ ...current, [letter]: !current[letter] }))}
                    style={[styles.row, { minHeight: 48 }]}>
                    <Text style={{ color: theme.ai, fontSize: 20, fontWeight: '900' }}>{closed ? '▸' : '▾'} {letter}</Text>
                    <Text style={{ color: theme.textMuted }}>{members.length} {members.length === 1 ? 'character' : 'characters'}</Text>
                  </Pressable>
                  {!closed && members.map((character) => (
                    <View key={character.id} style={[box, { backgroundColor: theme.background }]}>
                      <Text style={[styles.heading, { color: theme.text }]}>{character.name}</Text>
                      <Text style={{ color: theme.textMuted }}>@{character.handle}{character.instagram_username ? ` · Instagram @${character.instagram_username}` : ' · no Instagram source'}</Text>
                      <Text style={{ color: character.active ? theme.ai : theme.danger, fontWeight: '700' }}>{character.active ? 'Active' : 'Paused · skipped by automatic checks'}</Text>
                      <Text style={{ color: theme.textMuted }}>{`Last checked: ${when(character.last_checked)}`}</Text>
                      <Text style={{ color: theme.textMuted }}>{`Next check: ${when(character.next_check)}`}</Text>
                      <Text style={{ color: theme.text }}>
                        {`New items found last check: ${character.last_new} ${character.last_new === 1 ? 'highlight item' : 'highlight items'}`}
                      </Text>
                      <Text style={{ color: character.status === 'failed' ? theme.danger : theme.text }}>
                        {character.status === 'failed' ? `Status: Failed${character.error ? ` — ${character.error}` : ''}` : character.status === 'ok' ? 'Status: OK' : 'Status: Not checked yet'}
                      </Text>
                      {character.status === 'failed' && character.next_check ? <Text style={{ color: theme.textMuted }}>{`Retry with backoff at ${when(character.next_check)}. The normal 10-hour check still runs.`}</Text> : null}
                      {character.removed_pre_2026 ? <Text style={{ color: theme.textMuted }}>{`Pre-2026 items removed: ${character.removed_pre_2026}`}</Text> : null}
                      <View style={styles.actions}>
                        {button('Check now', () => checkHighlightCharacter(character), !character.active || !character.instagram_username)}
                      </View>
                      {!character.highlights.length ? <Text style={{ color: theme.textMuted }}>No highlights stored. Only 2026-10-01 or newer items appear here.</Text> : null}
                      {character.highlights.map((highlight) => {
                        const previewKey = `${character.id}/${highlight.id}`;
                        const previewing = Boolean(previewHighlight[previewKey]);
                        const page = highlightPages[previewKey] ?? 0;
                        const pageSize = 12;
                        const pages = Math.max(1, Math.ceil(highlight.items.length / pageSize));
                        const currentPage = Math.min(page, pages - 1);
                        const pageItems = highlight.items.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
                        const dates = highlight.oldest_label && highlight.newest_label
                          ? highlight.oldest_label === highlight.newest_label ? highlight.oldest_label : `${highlight.oldest_label} – ${highlight.newest_label}`
                          : 'Unknown date';
                        return (
                          <View key={highlight.id} style={[box, { backgroundColor: theme.surface }]}>
                            <View style={styles.row}>
                              {highlight.cover_url
                                ? <Image source={{ uri: highlight.cover_url }} accessibilityLabel={`${highlight.title} cover`} style={styles.highlightCover} resizeMode="cover" />
                                : <View style={[styles.highlightCover, styles.avatarFallback, { backgroundColor: theme.aiSurface }]}><Text style={{ color: theme.ai, fontWeight: '800' }}>{highlight.title.slice(0, 1).toUpperCase()}</Text></View>}
                              <View style={styles.grow}>
                                <Text style={{ color: theme.text, fontWeight: '700' }}>{highlight.title}</Text>
                                <Text style={{ color: theme.textMuted }}>{`${highlight.item_count} ${highlight.item_count === 1 ? 'item' : 'items'}${highlight.held_count ? ` · ${highlight.held_count} held (Unknown date)` : ''}`}</Text>
                                <Text style={{ color: theme.textMuted }}>{`Oldest to newest: ${dates}`}</Text>
                                <Text style={{ color: highlight.status === 'Paused' ? theme.danger : highlight.status === 'Active' ? theme.ai : theme.textMuted, fontWeight: '600' }}>{`Status: ${highlight.status}`}</Text>
                              </View>
                            </View>
                            <View style={styles.actions}>
                              {button(previewing ? 'Hide items' : `Preview items (${highlight.items.length})`, () => setPreviewHighlight((current) => ({ ...current, [previewKey]: !previewing })))}
                              {button(highlight.paused ? 'Resume' : 'Pause', () => toggleHighlightPaused(highlight))}
                              {button('Delete highlight', () => deleteAdminHighlight(highlight), false, false, true)}
                            </View>
                            {previewing ? (
                              <View style={{ gap: 8 }}>
                                <Text style={{ color: theme.textMuted }}>Thumbnails only. Videos do not play in this list.</Text>
                                {pageItems.map((item) => (
                                  <View key={item.id} style={[styles.row, { borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.border, paddingTop: 8 }]}>
                                    {item.thumbnail_url
                                      ? <Image source={{ uri: item.thumbnail_url }} accessibilityLabel={`${item.media_type === 'video' ? 'Video' : 'Photo'} thumbnail`} style={styles.previewThumb} resizeMode="cover" />
                                      : <View style={[styles.previewThumb, styles.avatarFallback, { backgroundColor: theme.aiSurface }]}><Text style={{ color: theme.ai }}>{item.media_type === 'video' ? '▶' : '▧'}</Text></View>}
                                    <View style={styles.grow}>
                                      <Text style={{ color: theme.text, fontWeight: '600' }}>{`${item.media_type === 'video' ? 'Video' : 'Photo'} · ${item.date_label}`}</Text>
                                      <Text style={{ color: item.status === 'Unknown date' ? theme.danger : theme.textMuted }}>{`Status: ${item.status}`}</Text>
                                    </View>
                                    {button('Delete item', () => deleteAdminHighlightItem(highlight, item.id), false, false, true)}
                                  </View>
                                ))}
                                {highlight.items.length > pageSize ? (
                                  <View style={styles.row}>
                                    {button('Previous page', () => setHighlightPages((current) => ({ ...current, [previewKey]: Math.max(0, currentPage - 1) })), currentPage === 0)}
                                    <Text style={{ color: theme.textMuted }}>{`Page ${currentPage + 1} of ${pages}`}</Text>
                                    {button('Next page', () => setHighlightPages((current) => ({ ...current, [previewKey]: Math.min(pages - 1, currentPage + 1) })), currentPage >= pages - 1)}
                                  </View>
                                ) : null}
                              </View>
                            ) : null}
                          </View>
                        );
                      })}
                    </View>
                  ))}
                </View>
              );
            })}
          </>
        )}

        {effectiveTab === 'posts' && postsSection === 'schedule' && managed !== null && (
          <>
            <View style={{ gap: 6, paddingHorizontal: 2, paddingBottom: 4 }}>
              <Text style={[styles.title, { color: theme.text }]}>Scheduled Content</Text>
              <Text style={{ color: theme.textMuted }}>Manage upcoming posts across your AI characters.</Text>
            </View>
            <View style={styles.statsGrid}>
              <View style={[styles.statCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <Ionicons name="calendar-outline" size={20} color={theme.ai} />
                <Text style={[styles.statValue, { color: theme.text }]}>{scheduled.length}</Text>
                <Text style={[styles.statLabel, { color: theme.text }]}>Scheduled posts</Text>
              </View>
              <View style={[styles.statCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <Ionicons name="people-outline" size={20} color={theme.ai} />
                <Text style={[styles.statValue, { color: theme.text }]}>{scheduledFolders.reduce((total, folder) => total + folder.character_count, 0)}</Text>
                <Text style={[styles.statLabel, { color: theme.text }]}>Characters</Text>
              </View>
            </View>
            <View style={[box, { borderRadius: 20 }]}>
              <View style={styles.row}>
                <Ionicons name="information-circle-outline" size={20} color={theme.ai} />
                <Text style={[styles.heading, { color: theme.text }]}>Automatic publishing</Text>
              </View>
              <Text style={{ color: theme.textMuted }}>AI-fetched posts schedule themselves automatically. One post publishes per day per AI character, picture or reel. Admin approval is not needed.</Text>
            </View>
            {scheduleError ? <Text accessibilityRole="alert" style={{ color: theme.textMuted }}>{scheduleError}</Text> : null}
            {!scheduledFolders.length && !scheduleError ? (
              <View style={[box, { borderRadius: 20, padding: 22, alignItems: 'center' }]}>
                <Ionicons name="calendar-clear-outline" size={36} color={theme.textMuted} />
                <Text style={[styles.heading, { color: theme.text, textAlign: 'center' }]}>Nothing scheduled yet</Text>
                <Text style={{ color: theme.textMuted, textAlign: 'center' }}>New scheduled posts will appear here, grouped by character.</Text>
              </View>
            ) : null}
            {scheduledFolders.map((folder) => <View key={folder.letter} style={[box, { borderRadius: 20, padding: 14 }]}>
              <View style={styles.row}>
                <Text style={[styles.heading, { color: theme.ai }]}>{folder.letter}</Text>
                <Text style={{ color: theme.textMuted }}>{folder.character_count} {folder.character_count === 1 ? 'character' : 'characters'} · {folder.post_count} queued</Text>
              </View>
              {folder.characters.map((character) => <View key={character.id} style={[box, styles.profileCard, { borderRadius: 16, backgroundColor: theme.background }]}>
                <Text style={[styles.heading, { color: theme.text }]}>{character.name}</Text>
                <Text style={{ color: theme.textMuted }}>@{character.handle} · {character.post_count} queued · {character.active ? 'Active' : 'Paused'}</Text>
                {character.posts.map((post) => {
                  const exactDate = post.scheduled_date ?? post.scheduled_at.slice(0, 10);
                  const editing = scheduleEditId === post.id;
                  return <View key={post.id} style={[box, { borderRadius: 14, backgroundColor: theme.surface }]}>
                    <Text style={{ color: theme.text, fontWeight: '700' }}>{`Publishes ${exactDate} · ${post.scheduled_at.slice(11, 16)} UTC`}</Text>
                    <Text style={{ color: theme.textMuted }}>{post.media_type === 'video' ? 'Reel / video' : 'Photo'} · {post.media_count} {post.media_count === 1 ? 'file' : 'files'}{post.character_active ? '' : ' · Character paused'}</Text>
                    {editing ? <>
                      {input('Caption', scheduleEditCaption, setScheduleEditCaption, 2200, true)}
                      <View style={styles.row}>
                        <View style={styles.grow}>{input('Date (YYYY-MM-DD)', scheduleEditDate, setScheduleEditDate, 10)}</View>
                        <View style={styles.grow}>{input('Time (HH:MM)', scheduleEditTime, setScheduleEditTime, 5)}</View>
                      </View>
                      <Text style={{ color: theme.textMuted }}>Date and time use the local timezone of this device.</Text>
                      <View style={styles.actions}>
                        {button('Save changes', () => void perform(async () => {
                          const when = localScheduleToIso(scheduleEditDate, scheduleEditTime);
                          if (!when) throw new Error('Choose a valid future date and time.');
                          await aiCharacters.editManagedPost(post.id, scheduleEditCaption, when);
                          setScheduleEditId('');
                          await loadSchedule();
                          setPostsRevision((value) => value + 1);
                          setNotice('Scheduled post updated.');
                        }))}
                        {button('Cancel edit', () => setScheduleEditId(''))}
                      </View>
                    </> : <>
                      {post.body ? <Text style={{ color: theme.text }}>{post.body}</Text> : null}
                      <View style={styles.actions}>
                        {button('Edit or reschedule', () => startScheduleEdit(post))}
                        {button('Delete scheduled post', () => void perform(async () => {
                          if (!await confirm({ title: 'Delete scheduled post?', message: 'This post will not be published.', confirmLabel: 'Delete post', destructive: true })) return;
                          await aiCharacters.cancelScheduled(post.id);
                          if (scheduleEditId === post.id) setScheduleEditId('');
                          await loadSchedule();
                          setPostsRevision((value) => value + 1);
                          setNotice('Scheduled post deleted.');
                        }), false, false, true)}
                      </View>
                    </>}
                  </View>;
                })}
              </View>)}
            </View>)}
          </>
        )}
      </ScrollView> : null}
      {managed !== null && !isImportScreen ? (
        <View style={[styles.quickBar, { backgroundColor: theme.surface, borderTopColor: theme.border, paddingBottom: Math.max(safeBottom, 8), paddingHorizontal: gutter }]}>
          <View style={[styles.quickBarInner, { maxWidth: contentMax }]}>
            {([
              { key: 'home' as CenterTab, label: 'Home', icon: 'grid-outline' as const },
              { key: 'characters' as CenterTab, label: 'Characters', icon: 'people-outline' as const },
              { key: 'posts' as CenterTab, label: 'Content', icon: 'albums-outline' as const },
              { key: 'create' as CenterTab, label: 'Create', icon: 'add-circle-outline' as const },
            ]).map((item) => {
              const chosen = effectiveTab === item.key;
              return (
                <Pressable key={item.key} accessibilityRole="tab" accessibilityState={{ selected: chosen }}
                  accessibilityLabel={item.label}
                  disabled={busy}
                  onPress={() => {
                    if (item.key === 'create') goCreate(createSection);
                    else if (item.key === 'posts') goPosts(postsSection);
                    else goTab(item.key);
                  }}
                  style={[styles.navItem, { opacity: busy ? 0.55 : 1 }]}
                >
                  <Ionicons name={item.icon} size={21} color={chosen ? theme.ai : theme.textMuted} />
                  <Text style={[styles.quickLabel, { color: chosen ? theme.ai : theme.textMuted }]} numberOfLines={1}>{item.label}</Text>
                  {chosen ? <View style={[styles.navIndicator, { backgroundColor: theme.ai }]} /> : null}
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}
      <Modal visible={Boolean(googleDrivePreview)} transparent animationType="slide" onRequestClose={() => {
        setGoogleDrivePreview(null);
        setGoogleDriveChoosingCharacter(false);
        setGoogleDriveAttached(null);
      }}>
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: '#0009' }}>
          <View style={{ maxHeight: '88%', minHeight: '48%', borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 18, paddingTop: 18, paddingBottom: Math.max(insets.bottom, 12) + 18, gap: 14, backgroundColor: theme.surface }}>
            <View style={styles.row}>
              <Text style={[styles.heading, styles.grow, { color: theme.text }]} numberOfLines={2}>
                {googleDriveAttached ? 'Review and publish' : googleDriveChoosingCharacter ? 'Choose an AI character' : 'Google Drive preview'}
              </Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Close preview" onPress={() => {
                setGoogleDrivePreview(null);
                setGoogleDriveChoosingCharacter(false);
                setGoogleDriveAttached(null);
              }} style={styles.button}>
                <Ionicons name="close" size={22} color={theme.text} />
              </Pressable>
            </View>
            {googleDrivePreview ? (
              <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: 14 }} keyboardShouldPersistTaps="handled">
                {googleDriveAttached ? (
                  <View style={{ gap: 12 }}>
                    <View style={styles.row}>
                      <Ionicons name="checkmark-circle" size={26} color="#16A34A" />
                      <View style={styles.grow}><Text style={{ color: theme.text, fontWeight: '800' }}>Saved to Esogram</Text><Text style={{ color: theme.textMuted }}>{googleDriveAttached.fileName} · {googleDriveAttached.characterName}</Text><Text style={{ color: theme.textMuted }}>Compressed {(googleDriveAttached.originalSize / (1024 * 1024)).toFixed(1)} MB to {(googleDriveAttached.size / (1024 * 1024)).toFixed(1)} MB</Text></View>
                    </View>
                    <Text style={{ color: theme.text, fontWeight: '700' }}>Auto-generated caption · Edit before publishing</Text>
                    {input('Caption', googleDriveCaption, setGoogleDriveCaption, 2200, true)}
                    <View style={styles.actions}>
                      <Pressable accessibilityRole="button" onPress={() => setGoogleDriveScheduleEnabled(false)} style={[styles.button, { borderColor: theme.border, backgroundColor: !googleDriveScheduleEnabled ? theme.aiSurface : theme.background }]}><Text style={{ color: theme.text, fontWeight: '700' }}>Publish now</Text></Pressable>
                      <Pressable accessibilityRole="button" onPress={() => setGoogleDriveScheduleEnabled(true)} style={[styles.button, { borderColor: theme.border, backgroundColor: googleDriveScheduleEnabled ? theme.aiSurface : theme.background }]}><Text style={{ color: theme.text, fontWeight: '700' }}>Schedule</Text></Pressable>
                    </View>
                    {googleDriveScheduleEnabled ? <View style={{ gap: 8 }}>
                      {input('Date (YYYY-MM-DD)', scheduleDate, setScheduleDate, 10)}
                      {input('Time (HH:MM)', scheduleTime, setScheduleTime, 5)}
                      <Text style={{ color: theme.textMuted }}>Uses your device local time. The post appears in Scheduled.</Text>
                    </View> : null}
                    <Pressable accessibilityRole="button" disabled={googleDriveAttaching || !googleDriveCaption.trim()} onPress={() => void perform(publishGoogleDrivePost)} style={[styles.button, { minHeight: 48, borderColor: theme.ai, backgroundColor: theme.aiSurface }]}><Text style={{ color: theme.text, fontWeight: '800', textAlign: 'center' }}>{googleDriveScheduleEnabled ? 'Schedule post' : 'Publish post'}</Text></Pressable>
                  </View>
                ) : !googleDriveChoosingCharacter ? (
                  <>
                    <View style={{ minHeight: 180, maxHeight: 320, borderRadius: 14, overflow: 'hidden', backgroundColor: theme.background, alignItems: 'center', justifyContent: 'center' }}>
                      {googleDrivePreview.thumbnailLink ? (
                        <Image source={{ uri: googleDrivePreview.thumbnailLink }} resizeMode="contain" style={{ width: '100%', height: 260 }} />
                      ) : (
                        <Ionicons name={googleDrivePreview.mimeType.startsWith('video/') ? 'videocam' : 'image'} size={64} color={theme.ai} />
                      )}
                    </View>
                    <Text style={{ color: theme.text, fontWeight: '700' }} numberOfLines={2}>{googleDriveBatch.length > 1 ? `${googleDriveBatch.length} photos selected` : googleDrivePreview.name}</Text>
                    <Text style={{ color: theme.textMuted }}>{googleDriveBatch.length > 1 ? 'They will post together as one carousel.' : `${googleDrivePreview.mimeType.startsWith('video/') ? 'Video' : 'Photo'}${googleDrivePreview.size ? ` · ${(Number(googleDrivePreview.size) / (1024 * 1024)).toFixed(1)} MB` : ''}`}</Text>
                    <View style={styles.actions}>
                      <Pressable accessibilityRole="button" onPress={() => {
                        if (googleDrivePreview.webViewLink) void Linking.openURL(googleDrivePreview.webViewLink);
                        else void Linking.openURL(`https://drive.google.com/file/d/${encodeURIComponent(googleDrivePreview.id)}/view`);
                      }} style={[styles.button, { borderColor: theme.border }]}><Text style={{ color: theme.text }}>Open in Google Drive</Text></Pressable>
                      <Pressable accessibilityRole="button" onPress={() => setGoogleDriveChoosingCharacter(true)} style={[styles.button, { borderColor: theme.ai, backgroundColor: theme.aiSurface }]}><Text style={{ color: theme.text, fontWeight: '700' }}>{googleDriveBatch.length > 1 ? `Attach ${googleDriveBatch.length} photos to Character` : 'Attach to Character'}</Text></Pressable>
                    </View>
                  </>
                ) : (
                  <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8 }}>
                    {(managed ?? []).map((character) => (
                      <Pressable key={character.id} accessibilityRole="button" disabled={googleDriveAttaching}
                        onPress={() => void attachGoogleDriveFile(character)}
                        style={[styles.row, styles.button, { justifyContent: 'flex-start', borderColor: theme.border, opacity: googleDriveAttaching ? 0.5 : 1 }]}>
                        <Ionicons name="person-circle-outline" size={24} color={theme.ai} />
                        <Text style={{ color: theme.text, fontWeight: '600', flex: 1 }}>{character.name}</Text>
                        {googleDriveAttaching && googleDriveAttachingCharacterId === character.id ? <ActivityIndicator color={theme.ai} /> : <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />}
                      </Pressable>
                    ))}
                    {googleDriveAttaching ? <Text accessibilityLiveRegion="polite" style={{ color: theme.textMuted }}>Downloading {googleDriveBatch.length > 1 ? `${googleDriveBatch.length} photos` : googleDrivePreview.name} from Google Drive and saving to Esogram for {managed?.find((item) => item.id === googleDriveAttachingCharacterId)?.name || 'the selected character'}. Keep this screen open.</Text> : null}
                    {!(managed ?? []).length ? (
                      <Text style={{ color: theme.textMuted }}>There are no active AI characters to attach this media to.</Text>
                    ) : null}
                    <Pressable accessibilityRole="button" disabled={googleDriveAttaching} onPress={() => setGoogleDriveChoosingCharacter(false)} style={styles.button}>
                      <Text style={{ color: theme.text }}>Back to video</Text>
                    </Pressable>
                  </ScrollView>
                )}
              </ScrollView>
            ) : null}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function CharacterPhotos({ post, color, border }: { post: AiCharacterEntry; color: string; border: string }) {
  const images = post.media_urls?.length ? post.media_urls : post.media_url ? [post.media_url] : [];
  const [index, setIndex] = useState(0);
  if (!images.length) return null;
  if (post.media_type === 'video') {
    return post.poster_url
      ? <Image source={{ uri: post.poster_url }} accessibilityLabel={`Video by ${post.author_name}`} style={styles.postPhoto} resizeMode="cover" />
      : <Text style={{ color }}>Video by {post.author_name}</Text>;
  }
  const current = Math.min(index, images.length - 1);
  return <View>
    <Image source={{ uri: images[current] }} accessibilityLabel={`Photo ${current + 1} of ${images.length} by ${post.author_name}`} style={styles.postPhoto} resizeMode="contain" />
    {images.length > 1 ? <View style={styles.photoControls}>
      <Pressable accessibilityRole="button" accessibilityLabel="Previous photo" disabled={current === 0} onPress={() => setIndex(current - 1)} style={[styles.button, { borderColor: border, opacity: current === 0 ? 0.4 : 1 }]}><Text style={{ color }}>Previous</Text></Pressable>
      <Text style={{ color }}>{current + 1} / {images.length}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Next photo" disabled={current === images.length - 1} onPress={() => setIndex(current + 1)} style={[styles.button, { borderColor: border, opacity: current === images.length - 1 ? 0.4 : 1 }]}><Text style={{ color }}>Next</Text></Pressable>
    </View> : null}
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  dashboardHero: { position: 'relative', overflow: 'hidden', borderRadius: 26, padding: 22, gap: 7, backgroundColor: '#21143D', minHeight: 248 },
  dashboardHeroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 },
  dashboardEyebrow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dashboardEyebrowText: { color: '#E9D5FF', fontSize: 10, fontWeight: '900', letterSpacing: 1.5 },
  dashboardLive: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 6, backgroundColor: '#38245A' },
  dashboardLiveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#6EE7B7' },
  dashboardLiveText: { color: '#D9C8F3', fontSize: 9, fontWeight: '800', letterSpacing: 0.8 },
  dashboardHeroTitle: { color: '#FFFFFF', fontSize: 25, lineHeight: 30, fontWeight: '900' },
  dashboardHeroTitleAccent: { color: '#D8B4FE', fontSize: 25, lineHeight: 30, fontWeight: '900' },
  dashboardHeroCopy: { color: '#D6C8E8', fontSize: 13, lineHeight: 19, maxWidth: 270, marginTop: 2 },
  dashboardPrimaryAction: { alignSelf: 'flex-start', minHeight: 46, marginTop: 10, paddingHorizontal: 14, borderRadius: 14, backgroundColor: '#F0ABFC', flexDirection: 'row', alignItems: 'center', gap: 8 },
  dashboardPrimaryActionText: { color: '#25133F', fontWeight: '900', fontSize: 13 },
  dashboardOrbOne: { position: 'absolute', width: 180, height: 180, borderRadius: 90, right: -65, top: 45, backgroundColor: '#7139A6', opacity: 0.28 },
  dashboardOrbTwo: { position: 'absolute', width: 95, height: 95, borderRadius: 48, right: 45, bottom: -55, backgroundColor: '#D946EF', opacity: 0.2 },
  dashboardQuickActions: { flexDirection: 'row', gap: 10 },
  dashboardQuickCard: { flex: 1, minWidth: 0, borderRadius: 18, padding: 14, minHeight: 112, justifyContent: 'space-between', gap: 7 },
  dashboardQuickIcon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  dashboardQuickTitle: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  dashboardQuickCopy: { color: '#D8D2E5', fontSize: 11, fontWeight: '600' },
  dashboardSectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  dashboardSectionTitle: { fontSize: 17, fontWeight: '900' },
  dashboardSectionCaption: { color: '#A78BFA', fontSize: 9, fontWeight: '900', letterSpacing: 1.2 },
  dashboardStatCard: { minHeight: 148, justifyContent: 'flex-start', borderRadius: 20, borderWidth: 1, padding: 14 },
  dashboardStatIcon: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  content: { width: '100%', alignSelf: 'center', gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  grow: { flex: 1, minWidth: 0 },
  back: { minHeight: 48, minWidth: 48, justifyContent: 'center' },
  title: { fontSize: 22, fontWeight: '800', flexShrink: 1 },
  heading: { fontSize: 17, fontWeight: '700' },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 18, padding: 14, gap: 10 },
  input: { borderWidth: 1, borderRadius: 8, minHeight: 48, padding: 12 },
  multiline: { minHeight: 72, textAlignVertical: 'top' },
  avatarPreview: { width: 72, height: 72, borderRadius: 36 },
  avatar: { width: 56, height: 56, borderRadius: 28 },
  avatarFallback: { alignItems: 'center', justifyContent: 'center' },
  highlightCover: { width: 64, height: 64, borderRadius: 32 },
  previewThumb: { width: 56, height: 56, borderRadius: 8 },
  profileCard: { gap: 10 },
  profileHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  folderRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  folderLabel: { flex: 1, fontSize: 16, fontWeight: '700' },
  badge: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 999, paddingHorizontal: 12, minHeight: 36, justifyContent: 'center' },
  tabs: { flexDirection: 'row', flexWrap: 'nowrap', gap: 8, paddingVertical: 4, paddingRight: 8 },
  tab: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 16, minHeight: 48, justifyContent: 'center', alignItems: 'center' },
  subTabs: { paddingTop: 0, paddingBottom: 2 },
  subTab: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, minHeight: 48, justifyContent: 'center', alignItems: 'center' },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  statCard: { flexGrow: 1, flexBasis: '47%', minWidth: 0, borderWidth: StyleSheet.hairlineWidth, borderRadius: 18, padding: 16, gap: 3, minHeight: 104, justifyContent: 'center' },
  statValue: { fontSize: 24, fontWeight: '900' },
  statLabel: { fontSize: 14, fontWeight: '700' },
  statSub: { fontSize: 12, fontWeight: '500' },
  attentionRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 10 },
  accordionHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  details: { gap: 10, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 10 },
  quickBar: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 8 },
  quickBarInner: { width: '100%', alignSelf: 'center', flexDirection: 'row', justifyContent: 'space-around', gap: 4 },
  navItem: { flex: 1, minWidth: 0, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 3, paddingHorizontal: 4 },
  navIndicator: { position: 'absolute', top: 0, width: 22, height: 3, borderRadius: 2 },
  quickLabel: { fontSize: 11, fontWeight: '700' },
  selectedPhoto: { marginRight: 8, alignItems: 'center', gap: 4 },
  photoControls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  postPhoto: { width: '100%', aspectRatio: 1 },
  uploadRow: { flexDirection: 'row', gap: 10, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 8 },
  uploadThumb: { width: 56, height: 56, borderRadius: 8 },
  progressTrack: { height: 6, borderRadius: 3, overflow: 'hidden', marginTop: 4 },
  progressFill: { height: 6, borderRadius: 3 },
  button: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, minHeight: 48, paddingHorizontal: 12, justifyContent: 'center', alignItems: 'center' },
  colorCard: { borderWidth: 1, borderRadius: 22, padding: 16, gap: 12 },
  iconTile: { width: 46, height: 46, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  heroCard: { borderRadius: 26, padding: 20, gap: 8, overflow: 'hidden' },
  heroChip: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  heroChipText: { fontSize: 10, fontWeight: '900', letterSpacing: 1.2 },
  heroTitle: { fontSize: 26, lineHeight: 31, fontWeight: '900' },
  heroCopy: { fontSize: 13, lineHeight: 19, opacity: 0.92 },
});
