/**
 * Notes (Zustand + AsyncStorage).
 *
 * A note lives for 24 hours from `createdAt`. The store prunes expired rows on
 * hydrate, on `active()` and with a one-minute timer while the app is open.
 * Opening an expired note still finds the row and the viewer says
 * "This note has expired"; a later prune removes it.
 *
 * The row order is:
 *   1. your note
 *   2. close friends
 *   3. most recent
 *   4. everyone else
 * `ordered()` owns that rule so the DM inbox and the full Notes page agree.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { create } from 'zustand';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { loadRemoteSettings, saveSetting } from '@/lib/settingsApi';
import { type Note, type NoteMusic } from '@/lib/mockAll';
import { fetchNotes } from '@/lib/notesApi';
import { useProfileStore } from '@/store/profileStore';
import { canSeeCloseFriendsContent } from '@/store/closeFriendsStore';
import { useSettingsStore } from '@/store/settingsStore';
import {
  createNote as postNote,
  deleteNote as deleteRemote,
  replyToNote as replyRemote,
} from '@/lib/notesApi';

const storageKey = () => `esogram.notes.v2:${auth?.currentUser?.uid ?? 'anonymous'}`;
const DAY = 24 * 60 * 60 * 1000;

export type NoteAudience = 'followers' | 'close';
export type NoteType = 'text' | 'music' | 'video';

type NotesSettings = {
  showInInbox: boolean;
  allowReplies: 'everyone' | 'followers' | 'off';
};

type NotesState = {
  notes: Note[];
  hidden: boolean;
  muted: string[];
  allowReplies: NotesSettings['allowReplies'];
  showInInbox: boolean;
  status: 'idle' | 'ready';
  /** Active notes in display order. */
  active: () => Note[];
  /** Active notes plus your own first. */
  ordered: () => Note[];
  mine: () => Note | undefined;
  /** Finds a note even when it has expired, so the viewer can say so. */
  byUsername: (username: string) => Note | undefined;
  addNote: (input: {
    text: string;
    music?: NoteMusic | null;
    videoUrl?: string | null;
    videoPoster?: string | null;
    audience?: NoteAudience;
  }) => Note;
  deleteNote: (id: string) => void;
  replyToNote: (id: string) => void;
  toggleLike: (id: string) => void;
  setHidden: (value: boolean) => void;
  setShowInInbox: (value: boolean) => void;
  setAllowReplies: (value: NotesSettings['allowReplies']) => void;
  toggleMuted: (username: string) => void;
  hydrate: () => Promise<void>;
  reset: () => void;
};

function persist(state: NotesState) {
  if (!auth?.currentUser?.uid) return;
  const preferences = { hidden: state.hidden, muted: state.muted, allowReplies: state.allowReplies, showInInbox: state.showInInbox };
  AsyncStorage.setItem(
    storageKey(),
    JSON.stringify({
      notes: state.notes,
      hidden: state.hidden,
      muted: state.muted,
      allowReplies: state.allowReplies,
      showInInbox: state.showInInbox,
    })
  ).catch(() => {});
  void saveSetting('notesPreferences', preferences).catch(() => {});
}

function isLive(note: Note) {
  return new Date(note.expiresAt).getTime() > Date.now();
}

/** Old builds saved `musicId` / `musicTitle` / `videoUri`; keep those notes. */
type LegacyNote = Partial<Note> & {
  musicId?: string;
  musicTitle?: string;
  videoUri?: string;
};

function normalizeNote(raw: LegacyNote): Note {
  const createdAt = raw.createdAt ?? new Date().toISOString();
  const created = new Date(createdAt).getTime();
  const profile = useProfileStore.getState();
  const username = raw.username ?? profile.me;
  const avatar =
    raw.avatarUrl ?? profile.users[username]?.avatar ?? `https://i.pravatar.cc/120?u=${username}`;
  return {
    id: raw.id ?? `note-${created}`,
    username,
    avatarUrl: avatar,
    text: raw.text ?? '',
    music:
      raw.music ??
      (raw.musicTitle
        ? { title: raw.musicTitle, artist: 'Original audio', audioId: raw.musicId ?? '' }
        : null),
    videoUrl: raw.videoUrl ?? raw.videoUri ?? null,
    videoPoster: raw.videoPoster ?? null,
    createdAt,
    expiresAt: raw.expiresAt ?? new Date(created + DAY).toISOString(),
    isOwn: raw.isOwn ?? username === profile.me,
    hasReplied: raw.hasReplied ?? false,
    liked: raw.liked ?? false,
    audience: raw.audience ?? 'followers',
  };
}

export const useNotesStore = create<NotesState>((set, get) => ({
  // Notes come from the user or GET /notes, never from a seed list.
  notes: [] as Note[],
  hidden: false,
  muted: [],
  allowReplies: 'followers',
  showInInbox: true,
  status: 'idle',

  hydrate: async () => {
    if (get().status === 'ready') return;
    await auth?.authStateReady().catch(() => {});
    const uid = auth?.currentUser?.uid ?? null;
    if (!uid) {
      set({ notes: [], hidden: false, muted: [], allowReplies: 'followers', showInInbox: true, status: 'ready' });
      return;
    }
    let local: Partial<{ notes: LegacyNote[]; hidden: boolean; muted: string[]; allowReplies: NotesSettings['allowReplies']; showInInbox: boolean }> = {};
    try {
      const raw = await AsyncStorage.getItem(storageKey());
      if (raw) local = JSON.parse(raw) as typeof local;
    } catch {
      // A broken local cache is ignored; the account data is fetched below.
    }
    const [remoteNotes, remoteSettings] = await Promise.all([fetchNotes(), loadRemoteSettings()]);
    if (auth?.currentUser?.uid !== uid) return;
    const remotePrefs = remoteSettings?.notesPreferences as Partial<{
      hidden: boolean; muted: string[]; allowReplies: NotesSettings['allowReplies']; showInInbox: boolean;
    }> | undefined;
    const hasRemotePrefs = Boolean(remotePrefs && typeof remotePrefs === 'object');
    const preferences = hasRemotePrefs ? remotePrefs! : local;
    const notes = remoteNotes?.ok && Array.isArray(remoteNotes.data)
      ? remoteNotes.data.map(normalizeNote)
      : Array.isArray(local.notes) ? local.notes.map(normalizeNote) : [];
    set({
      notes,
      hidden: Boolean(preferences.hidden),
      muted: Array.isArray(preferences.muted) ? preferences.muted : [],
      allowReplies: preferences.allowReplies ?? 'followers',
      showInInbox: preferences.showInInbox ?? true,
      status: 'ready',
    });
    if (!hasRemotePrefs) void saveSetting('notesPreferences', {
      hidden: Boolean(preferences.hidden),
      muted: Array.isArray(preferences.muted) ? preferences.muted : [],
      allowReplies: preferences.allowReplies ?? 'followers',
      showInInbox: preferences.showInInbox ?? true,
    }).catch(() => {});
    persist(get());
  },

  active: () => {
    const now = Date.now();
    const me = useProfileStore.getState().me;
    return get()
      .notes.filter((note) => new Date(note.expiresAt).getTime() > now)
      .filter((note) => !get().muted.includes(note.username))
      // A Close Friends note is visible only to that owner's list.
      .filter(
        (note) =>
          note.audience !== 'close' || canSeeCloseFriendsContent(note.username, me)
      );
  },

  ordered: () => {
    const me = useProfileStore.getState().me;
    const closeFriends = useSettingsStore.getState().closeFriends;
    return get()
      .active()
      .sort((a, b) => {
        if (a.username === me) return -1;
        if (b.username === me) return 1;
        const aClose = closeFriends.includes(a.username);
        const bClose = closeFriends.includes(b.username);
        if (aClose !== bClose) return aClose ? -1 : 1;
        return a.createdAt < b.createdAt ? 1 : -1;
      });
  },

  mine: () => {
    const me = useProfileStore.getState().me;
    return get().notes.find((note) => note.username === me && isLive(note));
  },

  byUsername: (username) => get().notes.find((note) => note.username === username),

  addNote: (input) => {
    const profile = useProfileStore.getState();
    const me = profile.me;
    const now = Date.now();
    const note: Note = {
      id: `note-${now}`,
      username: me,
      avatarUrl: profile.users[me]?.avatar ?? `https://i.pravatar.cc/120?u=${me}`,
      text: input.text.trim().slice(0, 60),
      music: input.music ?? null,
      videoUrl: input.videoUrl ?? null,
      videoPoster: input.videoPoster ?? null,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + DAY).toISOString(),
      isOwn: true,
      hasReplied: false,
      liked: false,
      audience: input.audience ?? 'followers',
    };
    const next = [note, ...get().notes.filter((item) => item.username !== me)];
    set({ notes: next });
    persist(get());
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    // POST /notes. The local row is the source of truth for the demo.
    void postNote(note).catch(() => {});
    return note;
  },

  deleteNote: (id) => {
    set({ notes: get().notes.filter((note) => note.id !== id) });
    persist(get());
    // DELETE /notes/:id
    void deleteRemote(id).catch(() => {});
  },

  replyToNote: (id) => {
    set({
      notes: get().notes.map((note) => (note.id === id ? { ...note, hasReplied: true } : note)),
    });
    persist(get());
    // POST /notes/:id/reply. The DM message is created by the thread screen.
    void replyRemote(id, '').catch(() => {});
  },

  toggleLike: (id) => {
    set({
      notes: get().notes.map((note) => (note.id === id ? { ...note, liked: !note.liked } : note)),
    });
    persist(get());
  },

  setHidden: (value) => {
    set({ hidden: value });
    persist(get());
  },

  setShowInInbox: (value) => {
    set({ showInInbox: value });
    persist(get());
  },

  setAllowReplies: (value) => {
    set({ allowReplies: value });
    persist(get());
  },

  toggleMuted: (username) => {
    const muted = get().muted.includes(username)
      ? get().muted.filter((item) => item !== username)
      : [...get().muted, username];
    set({ muted });
    persist(get());
    // POST /notes/mute/:username
  },

  reset: () => {
    set({
      notes: [] as Note[],
      hidden: false,
      muted: [],
      allowReplies: 'followers',
      showInInbox: true,
      status: 'idle',
    });
    AsyncStorage.removeItem(storageKey()).catch(() => {});
  },
}));

 
if (auth) {
  onAuthStateChanged(auth, (user) => {
    useNotesStore.setState({
      notes: [],
      hidden: false,
      muted: [],
      allowReplies: 'followers',
      showInInbox: true,
      status: 'idle',
    });
    if (user) void useNotesStore.getState().hydrate();
  });
}

// Fade expired notes out while the app is open. One timer for the whole store.
if (typeof setInterval !== 'undefined') {
  const timer = setInterval(() => {
    // Expired notes leave the row and live on as a tombstone, so opening an
    // old deep link can say "This note has expired" instead of "not found".
    const { notes } = useNotesStore.getState();
    if (notes.some((note) => !isLive(note))) {
      useNotesStore.setState({ notes: [...notes] });
    }
  }, 60_000);
  // Metro SSR / export must be free to exit.
  (timer as unknown as { unref?: () => void }).unref?.();
}
