/**
 * Settings state (Zustand + AsyncStorage).
 *
 * One store for every toggle, choice, list, device row and deleted post that
 * the Settings screens show. A change is written three places:
 *   1. Zustand, so every screen reacts at once;
 *   2. AsyncStorage, so a restart keeps it;
 *   3. PATCH /api/settings/:key, so the Worker can store it (404 today: the
 *      device state stands).
 *
 * The global theme mode is still owned by `lib/theme.tsx`: the Theme screen
 * writes both, and this store keeps a copy for the menu subtitle.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import {
  STORAGE_CATEGORIES,
  type DeletedPost,
  type SettingsDevice,
} from '@/lib/settingsData';
import {
  type DownloadQuality,
  type TrustedDevice,
} from '@/lib/mockAccount';
import { loadRemoteSettings, saveAccountField, saveSetting, type RemoteResult } from '@/lib/settingsApi';
import { isApiConfigured } from '@/lib/config';
import { isStoryPrivacyEnforced, updateStoryAudienceMember } from '@/lib/storyApi';
import {
  logOutDevice as logOutDeviceRemote,
  logOutOtherDevices as logOutOtherDevicesRemote,
} from '@/lib/settingsApi';
import { useProfileStore } from '@/store/profileStore';

export type Audience = 'everyone' | 'followers' | 'off';
export type ThemeChoice = 'light' | 'dark';

/** Old "system" choices become the default light theme; the phone is ignored. */
export function normalizeThemeChoice(value: unknown): ThemeChoice | null {
  if (value === 'light' || value === 'dark') return value;
  if (value === 'system') return 'light';
  return null;
}
export type AccountKind = 'personal' | 'creator' | 'business';
export type TwoFactorMethod = 'authenticator';

export type PersonalDetails = {
  name: string;
  email: string;
  phone: string;
  /** ISO date: 1994-05-12. */
  birthday: string;
};

export type EmailPreferences = {
  security: boolean;
  updates: boolean;
  tips: boolean;
};

export type SettingsData = {
  privateAccount: boolean;
  activityStatus: boolean;
  readReceipts: boolean;
  allowRemixes: boolean;
  allowStorySharing: boolean;
  hideLikeCounts: boolean;
  suggestAccount: boolean;
  commentsFrom: Audience;
  hideOffensiveComments: boolean;
  commentKeywords: string[];
  tagsFrom: Audience;
  mentionsFrom: Audience;
  manualTagReview: boolean;
  messageRequests: boolean;
  showTyping: boolean;
  storyReplies: Audience;
  theme: ThemeChoice;
  language: string;
  dataSaver: boolean;
  autoPlay: boolean;
  downloadQuality: DownloadQuality;
  downloadRequestedAt: string | null;
  accountType: AccountKind;
  facebookConnected: boolean;
  facebookLogin: boolean;
  syncProfile: boolean;
  hiddenAdTopics: string[];
  twoFactor: boolean;
  twoFactorMethod: TwoFactorMethod | null;
  backupCodes: string[];
  trustedDevices: TrustedDevice[];
  biometric: boolean;
  savedLogin: boolean;
  emails: EmailPreferences;
  dailyLimit: number;
  dailyReminder: boolean;
  closeFriends: string[];
  hideStoryFrom: string[];
  restricted: string[];
  cacheBytes: number;
  lastPasswordChange: string;
  devices: SettingsDevice[];
  deletedPosts: DeletedPost[];
  personal: PersonalDetails;
};

export type ListKey = 'closeFriends' | 'hideStoryFrom' | 'restricted';

type SettingsState = SettingsData & {
  status: 'idle' | 'ready';
  hydrate: () => Promise<void>;
  updateSetting: <K extends keyof SettingsData>(key: K, value: SettingsData[K]) => void;
  updatePersonal: (patch: Partial<PersonalDetails>) => void;
  toggleInList: (key: ListKey, username: string) => void;
  setStoryAudienceMember: (key: 'closeFriends' | 'hideStoryFrom', username: string, included: boolean) => Promise<boolean>;
  addKeyword: (word: string) => void;
  removeKeyword: (word: string) => void;
  removeDevice: (id: string) => void;
  logoutOtherDevices: () => Promise<RemoteResult>;
  setBackupCodes: (codes: string[]) => void;
  removeTrustedDevice: (id: string) => void;
  restoreDeleted: (id: string) => void;
  deleteForever: (id: string) => void;
  clearCache: () => void;
  reset: () => void;
};

const STORAGE_KEY_PREFIX = 'esogram.settings.v2:';
const storageKey = () => STORAGE_KEY_PREFIX + (auth?.currentUser?.uid ?? 'anonymous');
let hydratedUid: string | null = null;

const CACHE_BYTES = STORAGE_CATEGORIES.find((item) => item.key === 'cache')?.bytes ?? 74_000_000;

function defaults(): SettingsData {
  return {
    privateAccount: false,
    hideStoryFrom: [],
    closeFriends: [],
    restricted: [],
    activityStatus: true,
    readReceipts: true,
    commentsFrom: 'everyone',
    hideOffensiveComments: true,
    commentKeywords: ['spam', 'giveaway'],
    tagsFrom: 'everyone',
    mentionsFrom: 'everyone',
    manualTagReview: true,
    storyReplies: 'everyone',
    messageRequests: true,
    showTyping: true,
    allowRemixes: true,
    allowStorySharing: true,
    hideLikeCounts: false,
    suggestAccount: true,
    theme: 'light',
    language: 'en',
    dataSaver: false,
    autoPlay: true,
    downloadQuality: 'high',
    downloadRequestedAt: null,
    cacheBytes: CACHE_BYTES,
    accountType: 'personal',
    facebookConnected: false,
    facebookLogin: false,
    syncProfile: true,
    hiddenAdTopics: [],
    twoFactor: false,
    twoFactorMethod: null,
    backupCodes: [],
    trustedDevices: [],
    biometric: false,
    savedLogin: true,
    emails: { security: true, updates: true, tips: false },
    dailyLimit: 0,
    dailyReminder: true,
    lastPasswordChange: '',
    devices: [],
    deletedPosts: [],
    personal: { name: '', email: '', phone: '', birthday: '' },
  };
}

function persistedFields(state: SettingsState): SettingsData {
  const {
    status, hydrate, updateSetting, updatePersonal, toggleInList, addKeyword,
    removeKeyword, removeDevice, logoutOtherDevices, setBackupCodes, setStoryAudienceMember,
    removeTrustedDevice, restoreDeleted, deleteForever, clearCache, reset,
    ...data
  } = state;
  // Backup codes are shown once after the server issues them, not persisted.
  return { ...data, backupCodes: [] };
}

const canPersist = typeof window !== 'undefined';
let hydrated = false;
let themeRevision = 0;
let storyAudienceQueue: Promise<unknown> = Promise.resolve();

function mergeRemote(base: SettingsData, remote: Record<string, unknown>): SettingsData {
  const next: SettingsData = { ...base };
  const target = next as Record<string, unknown>;
  for (const key of Object.keys(base)) {
    const value = remote[key];
    if (value === undefined || value === null) continue;
    const current = target[key];
    if (Array.isArray(current) && Array.isArray(value)) {
      target[key] = value;
    } else if (typeof value === typeof current && typeof value !== 'object') {
      target[key] = value;
    }
  }
  // Account privacy is stored on the users row, not as a JSON preference.
  if (typeof remote.is_private === 'boolean' || remote.is_private === 0 || remote.is_private === 1) {
    next.privateAccount = remote.is_private === true || remote.is_private === 1;
  }
  if (remote.emails && typeof remote.emails === 'object') {
    next.emails = { ...base.emails, ...(remote.emails as Partial<EmailPreferences>) };
  }
  if (remote.personal && typeof remote.personal === 'object') {
    next.personal = { ...base.personal, ...(remote.personal as Partial<PersonalDetails>) };
  }
  for (const key of ['closeFriends', 'hideStoryFrom'] as const) {
    if (Array.isArray(remote[key])) {
      next[key] = remote[key].filter((value): value is string => typeof value === 'string');
    }
  }
  return next;
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  ...defaults(),
  status: 'idle',

  hydrate: async () => {
    const uid = auth?.currentUser?.uid ?? null;
    if (!uid) return;
    if (get().status === 'ready' && hydratedUid === uid) return;
    const storageKey = STORAGE_KEY_PREFIX + uid;
    const seeded = defaults();
    const revisionAtStart = themeRevision;
    let saved: Partial<SettingsData> = {};
    try {
      const raw = await AsyncStorage.getItem(storageKey);
      if (raw) saved = JSON.parse(raw) as Partial<SettingsData>;
    } catch {
      // A corrupt blob starts from clean defaults.
    }

    let data: SettingsData = {
      ...seeded,
      ...saved,
      theme: normalizeThemeChoice(saved.theme) ?? seeded.theme,
      emails: { ...seeded.emails, ...(saved.emails ?? {}) },
      personal: { ...seeded.personal, ...(saved.personal ?? {}) },
      devices: Array.isArray(saved.devices) ? saved.devices : seeded.devices,
      deletedPosts: Array.isArray(saved.deletedPosts) ? saved.deletedPosts : seeded.deletedPosts,
      closeFriends: Array.isArray(saved.closeFriends) ? saved.closeFriends : seeded.closeFriends,
      hideStoryFrom: Array.isArray(saved.hideStoryFrom) ? saved.hideStoryFrom : seeded.hideStoryFrom,
      restricted: Array.isArray(saved.restricted) ? saved.restricted : seeded.restricted,
      commentKeywords: Array.isArray(saved.commentKeywords) ? saved.commentKeywords : seeded.commentKeywords,
      backupCodes: [],
      twoFactorMethod: saved.twoFactorMethod === 'authenticator' ? 'authenticator' : null,
      trustedDevices: Array.isArray(saved.trustedDevices) ? saved.trustedDevices : seeded.trustedDevices,
    };

    const remote = await loadRemoteSettings();
    // A fast account switch must never apply the previous account's response.
    if (auth?.currentUser?.uid !== uid) return;
    if (remote) data = mergeRemote(data, remote);
    data.theme = normalizeThemeChoice(data.theme) ?? seeded.theme;
    // A theme picked while the account settings were loading wins over a late
    // response, which may still hold the old account value.
    if (themeRevision !== revisionAtStart) data.theme = get().theme;
    set({ ...data, status: 'ready' });
    hydratedUid = uid;
    if (Array.isArray(saved.backupCodes) && saved.backupCodes.length) {
      await AsyncStorage.setItem(STORAGE_KEY_PREFIX + (auth?.currentUser?.uid ?? ''), JSON.stringify(persistedFields(get()))).catch(() => {});
    }
  },

  updateSetting: (key, value) => {
    let nextValue: SettingsData[typeof key] = value;
    if (key === 'theme') {
      const normalized = normalizeThemeChoice(value);
      if (!normalized) return;
      nextValue = normalized as SettingsData[typeof key];
      themeRevision += 1;
    }
    set({ [key]: nextValue } as unknown as Partial<SettingsState>);
    AsyncStorage.setItem(storageKey(), JSON.stringify(persistedFields(get()))).catch(() => {});
    void saveSetting(String(key), nextValue).catch(() => {});
  },

  updatePersonal: (patch) => {
    const personal = { ...get().personal, ...patch };
    set({ personal });
    AsyncStorage.setItem(storageKey(), JSON.stringify(persistedFields(get()))).catch(() => {});
    for (const [field, value] of Object.entries(patch)) {
      if (typeof value === 'string') void saveAccountField(field, value).catch(() => {});
    }
    const profile = useProfileStore.getState();
    if (patch.name && profile.users[profile.me]) profile.updateUser({ displayName: patch.name });
  },

  toggleInList: (key, username) => {
    const current = get()[key];
    const next = current.includes(username)
      ? current.filter((item) => item !== username)
      : [...current, username];
    set({ [key]: next } as unknown as Partial<SettingsState>);
    AsyncStorage.setItem(storageKey(), JSON.stringify(persistedFields(get()))).catch(() => {});
    void saveSetting(key, next).catch(() => {});
  },

  setStoryAudienceMember: (key, username, included) => {
    const owner = useProfileStore.getState().me;
    const task = storyAudienceQueue.then(async () => {
      if (!owner || useProfileStore.getState().me !== owner) return false;
      const current = get()[key];
      let next = included ? [...new Set([...current, username])] : current.filter((item) => item !== username);
      if (isApiConfigured) {
        if (!(await isStoryPrivacyEnforced())) return false;
        const remote = await updateStoryAudienceMember(key, username, included);
        if (!remote || useProfileStore.getState().me !== owner) return false;
        next = remote;
      }
      set({ [key]: next } as Pick<SettingsData, typeof key>);
      await AsyncStorage.setItem(storageKey(), JSON.stringify(persistedFields(get()))).catch(() => {});
      return true;
    });
    storyAudienceQueue = task.catch(() => false);
    return task.catch(() => false);
  },

  addKeyword: (word) => {
    const clean = word.trim().replace(/^,/, '').toLowerCase();
    if (!clean) return;
    const next = Array.from(new Set([...get().commentKeywords, clean]));
    set({ commentKeywords: next });
    AsyncStorage.setItem(storageKey(), JSON.stringify(persistedFields(get()))).catch(() => {});
    void saveSetting('commentKeywords', next).catch(() => {});
  },

  removeKeyword: (word) => {
    const next = get().commentKeywords.filter((item) => item !== word);
    set({ commentKeywords: next });
    AsyncStorage.setItem(storageKey(), JSON.stringify(persistedFields(get()))).catch(() => {});
    void saveSetting('commentKeywords', next).catch(() => {});
  },

  removeDevice: (id) => {
    const device = get().devices.find((item) => item.id === id);
    if (!device || device.current) return;
    set({ devices: get().devices.filter((item) => item.id !== id) });
    AsyncStorage.setItem(storageKey(), JSON.stringify(persistedFields(get()))).catch(() => {});
    void logOutDeviceRemote(id).catch(() => {});
  },

  logoutOtherDevices: async () => {
    const uid = auth?.currentUser?.uid;
    const result = await logOutOtherDevicesRemote();
    if (!result.ok) return result;
    if (!uid || auth?.currentUser?.uid !== uid) {
      return { ok: false, offline: false, message: 'Account changed. Check login activity for the previous account.' };
    }
    set({ devices: get().devices.filter((item) => item.current) });
    AsyncStorage.setItem(storageKey(), JSON.stringify(persistedFields(get()))).catch(() => {});
    return result;
  },

  setBackupCodes: (codes) => {
    set({ backupCodes: codes });
    AsyncStorage.setItem(storageKey(), JSON.stringify(persistedFields(get()))).catch(() => {});
  },

  removeTrustedDevice: (id) => {
    set({ trustedDevices: get().trustedDevices.filter((device) => device.id !== id) });
    AsyncStorage.setItem(storageKey(), JSON.stringify(persistedFields(get()))).catch(() => {});
  },

  restoreDeleted: (id) => {
    const post = get().deletedPosts.find((item) => item.id === id);
    if (!post) return;
    useProfileStore.getState().addPost(post.image, post.caption);
    set({ deletedPosts: get().deletedPosts.filter((item) => item.id !== id) });
    AsyncStorage.setItem(storageKey(), JSON.stringify(persistedFields(get()))).catch(() => {});
  },

  deleteForever: (id) => {
    set({ deletedPosts: get().deletedPosts.filter((item) => item.id !== id) });
    AsyncStorage.setItem(storageKey(), JSON.stringify(persistedFields(get()))).catch(() => {});
  },

  clearCache: () => {
    set({ cacheBytes: 0 });
    AsyncStorage.setItem(storageKey(), JSON.stringify(persistedFields(get()))).catch(() => {});
  },

  reset: () => {
    themeRevision += 1;
    set({ ...defaults(), status: 'ready' });
    AsyncStorage.removeItem(STORAGE_KEY_PREFIX + (auth?.currentUser?.uid ?? '')).catch(() => {});
  },
}));

if (canPersist) {
  // Firebase's first auth event fires after it restores the persisted session.
  // Keep each account's device cache isolated and reload its authoritative D1
  // settings whenever the signed-in UID changes.
  if (auth) {
    onAuthStateChanged(auth, (user) => {
      const uid = user?.uid ?? null;
      if (uid === hydratedUid && useSettingsStore.getState().status === 'ready') return;
      hydratedUid = null;
      setTimeout(() => {
        if (auth?.currentUser?.uid === uid) {
          if (uid) void useSettingsStore.getState().hydrate();
          else {
            themeRevision += 1;
            useSettingsStore.setState({ ...defaults(), status: 'idle' });
          }
        }
      }, 0);
    });
  }
  useSettingsStore.subscribe((state) => {
    const uid = auth?.currentUser?.uid;
    if (!uid || hydratedUid !== uid || state.status !== 'ready') return;
    AsyncStorage.setItem(STORAGE_KEY_PREFIX + uid, JSON.stringify(persistedFields(state))).catch(() => {});
  });
}

export const settingsStore = useSettingsStore;
