import { useEffect, useMemo, useState } from 'react';
import { auth } from '@/lib/firebase';
import { isApiConfigured } from '@/lib/config';
import { useProfileStore } from '@/store/profileStore';
import { useCreateStore, type CreateDraft } from '@/store/createStore';
import { useStoryStore } from '@/store/storyStore';
import type { StoryDraft } from '@/lib/storyData';
import { deleteProject, listProjects, subscribeDrafts, type Project } from './editorDraft';

export function useDraftOwner() {
  const username = useProfileStore(s => s.me);
  const [uid, setUid] = useState(auth?.currentUser?.uid);
  useEffect(() => auth?.onAuthStateChanged(user => setUid(user?.uid)), []);
  const owner = uid || (!isApiConfigured ? 'local-preview' : '');
  return { owner, username };
}

// Older pickers saved a smaller set of fields, before the shared editor existed.
function legacyDraft(item: StoryDraft | CreateDraft): Project {
  const story = 'uri' in item;
  const media = story ? [{ uri: item.uri, type: item.kind === 'photo' || item.kind === 'text' ? 'image' : 'video',
    width: 1080, height: 1920, duration: item.durationMs / 1000 }] : item.media;
  const duration = media[0]?.duration || 5;
  return {
    draftId: (story ? 'story:' : 'create:') + item.id, updatedAt: Date.parse(item.createdAt),
    clips: media.map((m, i) => ({ id: item.id + i, type: m.type === 'video' ? 'video' : 'photo',
      uri: m.uri, width: m.width, height: m.height, start: 0, end: m.duration || 5, sourceDuration: m.duration || 5 })),
    currentClip: 0, speed: 1, storyMode: story || item.kind === 'story', postMode: item.kind === 'post',
    audience: 'EVERYONE', caption: item.caption ?? '', stickers: [],
    texts: story ? (item.texts ?? []).map(t => ({ ...t, font: 'Classic', align: t.alignment, start: 0, end: duration, animation: 'None' })) : [],
    music: item.music ? { ...item.music, startTime: item.music.startTime ?? 0,
      previewUrl: 'previewUrl' in item.music ? item.music.previewUrl ?? undefined : undefined } : null,
    videoVolume: item.videoVolume ?? 1, musicLevel: item.musicVolume ?? 1, musicMuted: false,
    videoSize: '9:16', videoTransform: { scale: 1, x: 0, y: 0 }, photoRatios: {}, photoTransforms: {},
    slideFilters: {}, effectId: story ? item.effect ?? 'normal' : 'normal', transition: 'none', strokes: [], captions: [],
  };
}

export async function removeDraft(owner: string, username: string, id: string) {
  if (id.startsWith('story:')) return useStoryStore.getState().removeDraft(id.slice(6));
  if (id.startsWith('create:')) return useCreateStore.getState().deleteDraft(id.slice(7));
  await deleteProject(owner, username, id);
}

export function useProjects() {
  const { owner, username } = useDraftOwner();
  const stories = useStoryStore(s => s.drafts);
  const posts = useCreateStore(s => s.drafts);
  const [saved, setSaved] = useState<{ owner: string; rows: Project[] }>();
  const [failed, setFailed] = useState(false);
  const [retryKey, setRetryKey] = useState(0);
  useEffect(() => {
    let version = 0;
    const refresh = () => {
      const request = ++version;
      listProjects(owner, username).then(rows => {
        if (request === version) { setSaved({ owner, rows }); setFailed(false); }
      }).catch(() => { if (request === version) setFailed(true); });
    };
    refresh();
    const unsubscribe = subscribeDrafts(refresh);
    return () => { version++; unsubscribe(); };
  }, [owner, username, retryKey]);
  const projects = useMemo(() => !owner || saved?.owner !== owner ? [] :
    [...saved.rows, ...[...stories, ...posts]
      .filter(item => item.ownerId ? item.ownerId === owner : !isApiConfigured)
      .map(legacyDraft)].sort((a,b) => b.updatedAt - a.updatedAt),
  [owner, saved, stories, posts]);
  return { projects, owner, username, failed, loading: saved?.owner !== owner, retry: () => setRetryKey(key => key + 1) };
}
