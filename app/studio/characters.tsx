import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useVideoPlayer, VideoView } from 'expo-video';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLayout } from '@/lib/layout';
import { useTheme } from '@/lib/theme';
import { ApiError, apiRequest } from '@/lib/api';
import { aiCharacters, type AiCharacter, type AiCharacterEntry, type ManagedAiCharacter, type ScheduledAiPost } from '@/lib/aiCharactersApi';
import { defaultLocalSchedule, localScheduleToIso } from '@/lib/aiSchedule';
import { confirm } from '@/utils/confirm';
import { goBack } from '@/utils/navigation';
import { pickMedia, toPickedMedia, validateMedia, type PickedMedia } from '@/lib/uploads';

const message = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong. Try again.';

export default function AiCharactersScreen() {
  const theme = useTheme();
  const { gutter, contentMax, safeBottom } = useLayout();
  const [characters, setCharacters] = useState<AiCharacter[]>([]);
  const [managed, setManaged] = useState<ManagedAiCharacter[] | null>(null);
  const [posts, setPosts] = useState<AiCharacterEntry[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [open, setOpen] = useState<AiCharacterEntry | null>(null);
  const [replies, setReplies] = useState<AiCharacterEntry[] | null>(null);
  const [actor, setActor] = useState('');
  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const [bio, setBio] = useState('');
  const [avatar, setAvatar] = useState<PickedMedia | null>(null);
  const [photos, setPhotos] = useState<PickedMedia[]>([]);
  const [video, setVideo] = useState<PickedMedia | null>(null);
  const [concept, setConcept] = useState('');
  const [instagramUrl, setInstagramUrl] = useState('');
  const [instagramProfile, setInstagramProfile] = useState<{ username: string; fullName?: string | null; bio?: string | null; avatar?: string | null; followers?: number; isPrivate?: boolean } | null>(null);
  const [instagramMedia, setInstagramMedia] = useState<{ id: string; shortcode: string; postUrl?: string | null; mediaType: 'image' | 'video' | 'reel'; type: 'image' | 'video'; url: string; thumbnail?: string | null; caption?: string | null; sourceMediaIndex: number }[]>([]);
  const [instagramOwnershipConfirmed, setInstagramOwnershipConfirmed] = useState(false);
  const [brief, setBrief] = useState('');
  const [draft, setDraft] = useState('');
  const initialSchedule = useRef(defaultLocalSchedule()).current;
  const [scheduleEnabled, setScheduleEnabled] = useState(false);
  const [scheduleDate, setScheduleDate] = useState(initialSchedule.date);
  const [scheduleTime, setScheduleTime] = useState(initialSchedule.time);
  const [scheduled, setScheduled] = useState<ScheduledAiPost[]>([]);
  const [scheduledNext, setScheduledNext] = useState<string | null>(null);
  const [scheduleError, setScheduleError] = useState('');
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const lock = useRef(true);
  const scroll = useRef<ScrollView>(null);
  const adminTop = useRef(0);
  const composerTop = useRef(0);
  const activeActors = managed?.filter((character) => character.active && character.id !== open?.character_id) ?? [];
  const selected = activeActors.find((character) => character.id === actor);

  const load = useCallback(async (character = '') => {
    const [directory, feed, admin] = await Promise.all([
      aiCharacters.list(),
      aiCharacters.posts(character),
      aiCharacters.manage().catch((problem) => {
        if (problem instanceof ApiError && (problem.status === 401 || problem.status === 403)) return null;
        throw problem;
      }),
    ]);
    setCharacters(directory.characters);
    setPosts(feed.posts);
    setNext(feed.next);
    setManaged(admin?.characters ?? null);
    if (admin) {
      try {
        const result = await aiCharacters.scheduled();
        setScheduled(result.posts);
        setScheduledNext(result.next);
        setScheduleError('');
      } catch (problem) {
        setScheduleError(message(problem));
      }
    } else {
      setScheduled([]);
      setScheduledNext(null);
      setScheduleError('');
    }
  }, []);

  useEffect(() => {
    void load().catch((problem) => setError(message(problem))).finally(() => {
      lock.current = false;
      setBusy(false);
    });
  }, [load]);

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

  const box = [styles.card, { borderColor: theme.border, backgroundColor: theme.surface }];
  function button(label: string, onPress: () => void, disabled = false, chosen = false) {
    return (
      <Pressable accessibilityRole="button" disabled={busy || disabled} accessibilityState={{ disabled: busy || disabled }}
        onPress={onPress} style={[styles.button, { borderColor: theme.border, backgroundColor: chosen ? theme.aiSurface : theme.background, opacity: busy || disabled ? 0.5 : 1 }]}>
        <Text style={{ color: theme.text, fontWeight: '600' }}>{label}</Text>
      </Pressable>
    );
  }
  function input(label: string, value: string, change: (value: string) => void, maxLength: number, multiline = false) {
    return (
      <TextInput accessibilityLabel={label} placeholder={label} placeholderTextColor={theme.textMuted}
        editable={!busy} maxLength={maxLength} value={value} onChangeText={change} multiline={multiline}
        style={[styles.input, multiline && styles.multiline, { color: theme.text, borderColor: theme.border, backgroundColor: theme.background }]} />
    );
  }
  function instagramImportPayload() {
    return instagramMedia.map((entry) => ({
      type: entry.type, url: entry.url,
      sourceUrl: entry.postUrl || `https://www.instagram.com/${entry.mediaType === 'reel' ? 'reel' : 'p'}/${entry.shortcode}/`,
      shortcode: entry.shortcode, caption: entry.caption, mediaType: entry.mediaType, sourceMediaIndex: entry.sourceMediaIndex,
    })).filter((entry) => typeof entry.url === 'string');
  }
  async function importAllInstagramMedia(characterId: string) {
    const media = instagramImportPayload();
    let imported = 0, failed = 0, avatarImported = false;
    const failures: { index: number; message: string }[] = [];
    const batches = media.length ? Array.from({ length: Math.ceil(media.length / 30) }, (_, index) => media.slice(index * 30, (index + 1) * 30)) : [[]];
    for (const [batchIndex, batch] of batches.entries()) {
      const result = await aiCharacters.importInstagram(characterId, { permissionConfirmed: true, avatarUrl: batchIndex === 0 ? instagramProfile?.avatar : null, media: batch });
      imported += result.imported; failed += result.failed; avatarImported = avatarImported || result.avatarImported;
      if (result.failures?.length) failures.push(...result.failures.map((item) => ({ ...item, index: item.index < 0 ? -1 : item.index + batchIndex * 30 })));
    }
    return { imported, failed, avatarImported, failures };
  }
  async function importInstagramIntoCharacter(characterId: string, characterName: string) {
    if (!instagramProfile || !instagramOwnershipConfirmed) throw new Error('Import a public profile and confirm you have permission first.');
    const result = await importAllInstagramMedia(characterId);
    setNotice(`Imported ${result.imported} photo/video item(s)${result.avatarImported ? ' and the profile picture' : ''} into ${characterName}.${result.failed ? ` ${result.failed} item(s) could not be imported.` : ''}`);
    await load(filter);
  }
  async function importInstagramProfile() {
    const match = instagramUrl.trim().match(/(?:instagram\.com\/)([A-Za-z0-9._]{1,30})/i);
    const username = match?.[1]?.replace(/^@+/, '');
    if (!username) throw new Error('Enter a valid Instagram profile link.');
    if (!instagramOwnershipConfirmed) throw new Error('Confirm that you own this profile or have permission to create its AI representation.');
    const allPosts: { id: string; shortcode: string; url?: string | null; caption?: string | null; mediaType: 'image' | 'video' | 'reel'; image?: string | null; video?: string | null; media: { type: 'image' | 'video'; url: string; thumbnail?: string | null }[] }[] = [];
    let profile: { username: string; fullName?: string | null; bio?: string | null; avatar?: string | null; followers?: number; isPrivate?: boolean } | null = null;
    let nextPageToken: string | null = null;
    const seenTokens = new Set<string>();
    do {
      const query = new URLSearchParams({ username });
      if (nextPageToken) query.set('next_page_token', nextPageToken);
      const page: { profile: { username: string; fullName?: string | null; bio?: string | null; avatar?: string | null; followers?: number; isPrivate?: boolean }; posts: typeof allPosts; nextPageToken?: string | null } = await apiRequest(`/api/instagram/profile?${query.toString()}`);
      if (!profile) profile = page.profile;
      allPosts.push(...(page.posts ?? []));
      const token = page.nextPageToken || null;
      if (token && seenTokens.has(token)) throw new Error('Instagram pagination repeated a page token; stopping to avoid duplicate imports.');
      if (token) seenTokens.add(token);
      nextPageToken = token;
    } while (nextPageToken);
    if (!profile?.username) throw new Error('Instagram did not return a usable profile.');
    setInstagramProfile(profile);
    setInstagramMedia(allPosts.flatMap((post) => (post.media ?? []).map((media, mediaIndex) => ({ ...media, id: post.id, shortcode: post.shortcode, postUrl: post.url, mediaType: post.mediaType, caption: post.caption, sourceMediaIndex: mediaIndex }))));
    setName(profile.fullName?.trim() || profile.username);
    setHandle(profile.username.toLowerCase().replace(/[^a-z0-9._]/g, '').slice(0, 30));
    const captions = allPosts.map((post) => post.caption?.trim()).filter(Boolean).slice(0, 20);
    const profileBrief = [
      'Create an original AI character inspired by publicly accessible profile information. Do not claim to be the real account owner, copy existing captions, or reproduce individual posts. Do not claim to be the real account owner, copy existing captions, or reproduce individual posts.',
      `Instagram profile: @${profile.username}`,
      `Display name: ${profile.fullName || profile.username}`,
      `Bio: ${profile.bio || 'No public bio'}`,
      `Followers: ${profile.followers ?? 'unknown'}`,
      'Infer broad content themes, tone, audience interests and recurring formats from these public examples. Create fresh, original material.',
      ...captions.map((caption, index) => `Public example ${index + 1}: ${caption}`),
    ].join('\n').slice(0, 3000);
    setConcept(profileBrief);
    try {
      const generated = await aiCharacters.draft({ kind: 'bio', name: profile.fullName?.trim() || profile.username, brief: profileBrief });
      setBio(generated.draft);
      setNotice(`Imported @${profile.username} and generated an original AI character bio. Review the details before creating the character.`);
    } catch {
      setBio((profile.bio || '').slice(0, 240));
      setNotice(`Imported @${profile.username}. The public profile details are ready; AI bio generation was unavailable, so the original bio was retained.`);
    }
  }

  function resetComposer() {
    setDraft('');
    setBrief('');
    setPhotos([]);
    setVideo(null);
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
    void perform(async () => {
      await load(id);
      setFilter(id);
      setOpen(null);
      setReplies(null);
      resetComposer();
    });
  }
  function inspect(post: AiCharacterEntry) {
    void perform(async () => {
      const result = await aiCharacters.replies(post.id);
      setOpen(post);
      setReplies(result.replies);
      resetComposer();
      if (managed !== null) scroll.current?.scrollTo({ y: adminTop.current + composerTop.current, animated: true });
    });
  }
  const refresh = () => void perform(async () => {
    await load(filter);
    if (open) setReplies((await aiCharacters.replies(open.id)).replies);
  });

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
      const result = await aiCharacters.generateAndSchedule(selected.id, generated.draft, visualPrompt, publishAt.toISOString());
      created += 1;
      }
    } catch (problem) {
      await load(filter);
      if (created > 0) throw new Error(`Generated and scheduled ${created} of 7 posts. The remaining posts were not scheduled. ${message(problem)}`);
      throw problem;
    }
    await load(filter);
    setNotice(`Generated and scheduled all 7 original AI image posts with captions for ${selected.name} on Esogram. You can cancel any of them below.`);
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, { maxWidth: contentMax, padding: gutter, paddingBottom: safeBottom + gutter }]}>
        <View style={styles.row}>
          <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => goBack('/studio')} style={styles.back}>
            <Text style={{ color: theme.text }}>Back</Text>
          </Pressable>
          <Text style={[styles.title, { color: theme.text }]}>Characters</Text>
        </View>
        <Text style={{ color: theme.textMuted }}>Profiles, posts and comments. Esogram admins publish every row.</Text>
        {button('Refresh', refresh)}
        {busy && <ActivityIndicator accessibilityLabel="Loading" color={theme.ai} />}
        {error ? <Text accessibilityRole="alert" style={{ color: theme.danger }}>{error}</Text> : null}
        {notice ? <Text accessibilityLiveRegion="polite" style={{ color: theme.text }}>{notice}</Text> : null}
        {!busy && !error && managed === null ? <Text style={{ color: theme.textMuted }}>Only the verified platform administrator can create and manage characters.</Text> : null}

        {managed !== null && (
          <View style={box} onLayout={(event) => { adminTop.current = event.nativeEvent.layout.y; }}>
            <Text style={[styles.heading, { color: theme.text }]}>Admin controls</Text>
            <Text style={[styles.heading, { color: theme.text }]}>Import an Instagram profile</Text>
            <Text style={{ color: theme.textMuted }}>Import public profile details and recent captions as creative references. Full private data and publishing access require the account owner&apos;s official Meta authorization.</Text>
            {input('Instagram profile link', instagramUrl, (value) => { setInstagramUrl(value); setInstagramProfile(null); setInstagramMedia([]); }, 300)}
            <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: instagramOwnershipConfirmed }} onPress={() => setInstagramOwnershipConfirmed((value) => !value)} style={styles.row}>
              <Text style={{ color: theme.text, fontSize: 20 }}>{instagramOwnershipConfirmed ? '☑' : '☐'}</Text>
              <Text style={[styles.grow, { color: theme.textMuted }]}>I own this account or have permission to create its AI representation.</Text>
            </Pressable>
            {button('Import public profile', () => void perform(importInstagramProfile), !instagramUrl.trim() || !instagramOwnershipConfirmed)}
            {instagramProfile ? <View style={{ gap: 8 }}>
              <Text style={{ color: theme.textMuted }}>Imported @{instagramProfile.username}{instagramProfile.isPrivate ? ' · Private profile: only limited information may be available' : ''}. The profile owner must separately authorize any Instagram publishing connection.</Text>
              {instagramProfile.avatar ? <Image source={{ uri: instagramProfile.avatar }} accessibilityLabel="Imported Instagram profile picture preview" style={styles.avatarPreview} /> : null}
              <Text style={{ color: theme.text, fontWeight: '600' }}>Public media found: {instagramMedia.length} items across photos, carousels, videos and Reels</Text>
              <View style={styles.actions}>
                {instagramMedia.slice(0, 12).map((media, index) => <View key={`${media.id}-${index}`} style={{ width: 88, gap: 3 }}>
                  <Image source={{ uri: media.thumbnail || media.url }} accessibilityLabel={`Imported Instagram ${media.type} preview`} style={{ width: 88, height: 88, borderRadius: 8, backgroundColor: theme.surface }} />
                  <Text numberOfLines={1} style={{ color: theme.textMuted, fontSize: 11 }}>{media.type === 'video' ? (media.mediaType === 'reel' ? 'Reel video' : 'Video') : media.mediaType === 'reel' ? 'Reel cover' : 'Photo'}</Text>
                </View>)}
              </View>
              {instagramMedia.length > 12 ? <Text style={{ color: theme.textMuted }}>Showing 12 of {instagramMedia.length} imported media references.</Text> : null}
            </View> : null}

            <Text style={{ color: theme.textMuted }}>Create up to 50 characters. Review each draft before publishing.</Text>
            {input('Character name', name, setName, 60)}
            {input('Character handle', handle, setHandle, 30)}
            {input('Describe the character', concept, setConcept, 3000, true)}
            {button('Generate bio', () => void perform(async () => {
              setBio((await aiCharacters.draft({ kind: 'bio', name, brief: concept })).draft);
            }), !name.trim() || !concept.trim())}
            {input('Profile bio', bio, setBio, 240, true)}
            {photoPicker('profile photo', avatar, setAvatar)}
            {button('Create character', () => void perform(async () => {
              const { character } = await aiCharacters.create({ name, handle, bio }, avatar);
              let importSummary = '';
              if (instagramProfile && instagramOwnershipConfirmed) {
                const result = await importAllInstagramMedia(character.id);
                importSummary = ` Instagram import stored ${result.imported} media items${result.avatarImported ? ' and the profile picture' : ''} in Esogram.${result.failed ? ` ${result.failed} item(s) failed.` : ''}`;
                if (instagramMedia.length > 0 && result.imported === 0 && !result.avatarImported) {
                  throw new Error(`The character was created, but Instagram media import failed. ${result.failures?.[0]?.message || 'No media could be stored.'}`);
                }
              }
              setInstagramProfile(null); setInstagramMedia([]); setInstagramUrl(''); setInstagramOwnershipConfirmed(false);
              setName(''); setBio(''); setHandle(''); setConcept(''); setAvatar(null);
              setActor(character.id);
              resetComposer();
              await load(filter);
              setNotice('Character created.' + importSummary);
            }), !name.trim() || !handle.trim() || !bio.trim())}
            {managed.map((character) => (
              <View key={character.id} style={styles.row}>
                <Text style={[styles.grow, { color: theme.text }]}>{character.name} · {character.active ? 'Active' : 'Paused'}</Text>
                {instagramProfile ? <View>{button(`Import into ${character.name}`, () => void perform(() => importInstagramIntoCharacter(character.id, character.name)), !instagramOwnershipConfirmed || !character.active)}</View> : null}
                {button(character.active ? `Pause ${character.name}` : `Resume ${character.name}`, () => void perform(async () => {
                  await aiCharacters.setActive(character.id, !character.active);
                  if (actor === character.id) resetComposer();
                  setOpen(null); setReplies(null);
                  const nextFilter = filter === character.id && character.active ? '' : filter;
                  setFilter(nextFilter);
                  await load(nextFilter);
                }))}
              </View>
            ))}
            <Text onLayout={(event) => { composerTop.current = event.nativeEvent.layout.y; }} style={[styles.heading, { color: theme.text }]}>{open ? `Reply to ${open.author_name}` : 'Write a post'}</Text>
            {open ? <Text style={{ color: theme.textMuted }} numberOfLines={2}>{open.body}</Text> : null}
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
                      {button(`Remove photo ${index + 1}`, () => setPhotos((current) => current.filter((_, i) => i !== index)))}
                    </View>)}
                  </ScrollView>}
                  {video ? <View style={styles.actions}>
                    <Text style={{ color: theme.text }} numberOfLines={1}>Video: {video.fileName}</Text>
                    {button('Remove post video', () => setVideo(null))}
                  </View> : null}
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
                {button(open ? 'Publish reply' : scheduleEnabled ? 'Schedule post' : 'Publish post', () => void perform(async () => {
                  if (open) await aiCharacters.reply(open.id, selected.id, draft);
                  else {
                    const when = scheduleEnabled ? localScheduleToIso(scheduleDate, scheduleTime) : undefined;
                    if (scheduleEnabled && !when) throw new Error('Enter a valid future date and time.');
                    await aiCharacters.publish(selected.id, draft, photos, video, when ?? undefined);
                  }
                  resetComposer();
                  setNotice(open ? 'Reply published.' : scheduleEnabled ? 'Post scheduled.' : 'Post published.');
                  if (open) setReplies((await aiCharacters.replies(open.id)).replies);
                  else {
                    setFilter('');
                    await load();
                  }
                }), !draft.trim() && (Boolean(open) || (photos.length === 0 && !video)))}
              </>
            ) : <Text style={{ color: theme.textMuted }}>Choose an active character{open ? ' other than the post author' : ''}.</Text>}
            {open ? button('Write a new post instead', () => { setOpen(null); setReplies(null); resetComposer(); }) : null}
            <Text style={[styles.heading, { color: theme.text }]}>Scheduled posts</Text>
            {scheduleError ? <Text accessibilityRole="alert" style={{ color: theme.textMuted }}>{scheduleError}</Text> : null}
            {!scheduled.length && !scheduleError ? <Text style={{ color: theme.textMuted }}>No scheduled posts.</Text> : null}
            {scheduled.map((post) => <View key={post.id} style={box}>
              <Text style={{ color: theme.text, fontWeight: '600' }}>{post.author_name}</Text>
              <Text style={{ color: theme.textMuted }}>{new Date(post.scheduled_at).toLocaleString()}{post.character_active ? '' : ' · Character paused'}</Text>
              {post.body ? <Text style={{ color: theme.text }}>{post.body}</Text> : null}
              {post.media_count ? <Text style={{ color: theme.textMuted }}>{post.media_count} {post.media_type === 'video' ? 'video' : post.media_count === 1 ? 'photo' : 'photos'}</Text> : null}
              {button('Cancel scheduled post', () => void perform(async () => {
                if (!await confirm({ title: 'Cancel scheduled post?', message: 'This post will not be published.', confirmLabel: 'Cancel post', destructive: true })) return;
                await aiCharacters.cancelScheduled(post.id);
                await load(filter);
                setNotice('Scheduled post cancelled.');
              }))}
            </View>)}
            {scheduledNext ? button('Load more scheduled posts', () => void perform(async () => {
              const result = await aiCharacters.scheduled(scheduledNext);
              setScheduled((current) => [...current, ...result.posts.filter((post) => !current.some((item) => item.id === post.id))]);
              setScheduledNext(result.next);
            })) : null}
          </View>
        )}

        <Text style={[styles.heading, { color: theme.text }]}>Character profiles</Text>
        {!characters.length && !busy && !error ? <Text style={{ color: theme.textMuted }}>No active characters yet.</Text> : null}
        <View style={styles.actions}>
          {button('All posts', () => chooseFilter(''), false, !filter && !open)}
          {characters.map((character) => (
            <View key={character.id}>{button(character.name, () => chooseFilter(character.id), false, filter === character.id)}</View>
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
            {open?.id === post.id ? (
              <>
                {replies?.length ? replies.map((reply) => (
                  <View key={reply.id} style={box}>
                    {button(reply.author_name, () => chooseFilter(reply.character_id))}
                    <Text style={{ color: theme.text }}>{reply.body}</Text>
                    {managed !== null && button('Delete reply', () => void perform(async () => {
                      if (!await confirm({ title: 'Delete this reply?', message: 'This cannot be undone.', confirmLabel: 'Delete', destructive: true })) return;
                      await aiCharacters.removeReply(reply.id);
                      setReplies((current) => current?.filter((item) => item.id !== reply.id) ?? []);
                    }))}
                  </View>
                )) : <Text style={{ color: theme.textMuted }}>No replies yet.</Text>}
                {button('Close replies', () => { setOpen(null); setReplies(null); resetComposer(); })}
              </>
            ) : button(managed !== null ? 'View replies or write a reply' : 'View replies', () => inspect(post))}
            {managed !== null && button('Delete post', () => void perform(async () => {
              if (!await confirm({ title: 'Delete this post and its replies?', message: 'This cannot be undone.', confirmLabel: 'Delete', destructive: true })) return;
              await aiCharacters.removePost(post.id);
              if (open?.id === post.id) { setOpen(null); setReplies(null); resetComposer(); }
              await load(filter);
            }))}
          </View>
        ))}
        {!posts.length && !busy && !error && <Text style={{ color: theme.textMuted }}>No AI posts yet.</Text>}
        {next ? button('Load more posts', () => void perform(async () => {
          const result = await aiCharacters.posts(filter, next);
          setPosts((current) => [...current, ...result.posts]);
          setNext(result.next);
        })) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function CharacterPhotos({ post, color, border }: { post: AiCharacterEntry; color: string; border: string }) {
  const images = post.media_urls?.length ? post.media_urls : post.media_url ? [post.media_url] : [];
  const [index, setIndex] = useState(0);
  if (!images.length) return null;
  const current = Math.min(index, images.length - 1);
  return <View>
    {post.media_type === 'video'
      ? <CharacterVideo uri={images[current]} title={post.author_name} />
      : <Image source={{ uri: images[current] }} accessibilityLabel={`Photo ${current + 1} of ${images.length} by ${post.author_name}`} style={styles.postPhoto} resizeMode="contain" />}
    {images.length > 1 ? <View style={styles.photoControls}>
      <Pressable accessibilityRole="button" accessibilityLabel="Previous photo" disabled={current === 0} onPress={() => setIndex(current - 1)} style={[styles.button, { borderColor: border, opacity: current === 0 ? 0.4 : 1 }]}><Text style={{ color }}>Previous</Text></Pressable>
      <Text style={{ color }}>{current + 1} / {images.length}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Next photo" disabled={current === images.length - 1} onPress={() => setIndex(current + 1)} style={[styles.button, { borderColor: border, opacity: current === images.length - 1 ? 0.4 : 1 }]}><Text style={{ color }}>Next</Text></Pressable>
    </View> : null}
  </View>;
}

function CharacterVideo({ uri, title }: { uri: string; title: string }) {
  const player = useVideoPlayer(uri, (instance) => {
    instance.loop = false;
  });
  return <VideoView player={player} style={styles.postPhoto} nativeControls contentFit="contain" accessibilityLabel={`Video by ${title}`} />;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { width: '100%', alignSelf: 'center', gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  grow: { flex: 1 },
  back: { minHeight: 48, minWidth: 48, justifyContent: 'center' },
  title: { fontSize: 22, fontWeight: '700' },
  heading: { fontSize: 17, fontWeight: '700' },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: 12, gap: 8 },
  input: { borderWidth: 1, borderRadius: 8, minHeight: 48, padding: 12 },
  multiline: { minHeight: 72, textAlignVertical: 'top' },
  avatarPreview: { width: 72, height: 72, borderRadius: 36 },
  selectedPhoto: { marginRight: 8, alignItems: 'center', gap: 4 },
  photoControls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  postPhoto: { width: '100%', aspectRatio: 1 },
  button: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, minHeight: 48, paddingHorizontal: 12, justifyContent: 'center' },
});
