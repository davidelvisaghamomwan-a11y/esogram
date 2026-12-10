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
import { DEMO_ME, DEMO_USERS } from '@/lib/profileData';
import {
  SEED_DELETED_POSTS,
  SEED_DEVICES,
  STORAGE_CATEGORIES,
  type DeletedPost,
  type SettingsDevice,
} from '@/lib/settingsData';
import {
  SEED_TRUSTED_DEVICES,
  type DownloadQuality,
  type TrustedDevice,
} from '@/lib/mockAccount';
import { loadRemoteSettings, saveAccountField, saveSetting } from '@/lib/settingsApi';
import {
  logOutDevice as logOutDeviceRemote,
  logOutOtherDevices as logOutOtherDevicesRemote,
} from '@/lib/settingsApi';
import { useProfileStore } from '@/store/profileStore';

export type Audience = 'everyone' | 'followers' | 'off';
export type ThemeChoice = 'light' | 'dark' | 'system';
export type AccountKind = 'personal' | 'creator' | 'business';
export type TwoFactorMethod = 'authenticator' | 'sms' | 'whatsapp';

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
  /** Let Instagram suggest this account to people with similar interests. */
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
  /** ISO time of the last data-download request, or null. */
  downloadRequestedAt: string | null;
  accountType: AccountKind;
  twoFactor: boolean;
  twoFactorMethod: TwoFactorMethod | null;
  /** Eight one-time codes, made on the 2FA screen. Never sent to the server. */
  backupCodes: string[];
  /** Devices that skip the 2FA step. Removing one asks again next login. */
  trustedDevices: TrustedDevice[];
  biometric: boolean;
  savedLogin: boolean;
  emails: EmailPreferences;
  /** Minutes; 0 means no daily limit. */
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
  addKeyword: (word: string) => void;
  removeKeyword: (word: string) => void;
  removeDevice: (id: string) => void;
  logoutOtherDevices: () => void;
  setBackupCodes: (codes: string[]) => void;
  removeTrustedDevice: (id: string) => void;
  restoreDeleted: (id: string) => void;
  deleteForever: (id: string) => void;
  clearCache: () => void;
  reset: () => void;
};

const STORAGE_KEY = 'instaclone.settings.v1';

const CACHE_BYTES = STORAGE_CATEGORIES.find((item) => item.key === 'cache')?.bytes ?? 74_000_000;

function defaults(): SettingsData {
  const me = DEMO_USERS[DEMO_ME];
  return {
    // Who can see your content.
    privateAccount: me?.isPrivate ?? false,
    hideStoryFrom: [],
    closeFriends: ['lina_bakes', 'maya.films'],
    restricted: ['sam_surfs'],

    // How others interact with you.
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

    // App and media.
    theme: 'system',
    language: 'en',
    dataSaver: false,
    autoPlay: true,
    downloadQuality: 'high',
    downloadRequestedAt: null,
    cacheBytes: CACHE_BYTES,

    // Account.
    accountType: 'personal',
    twoFactor: false,
    twoFactorMethod: null,
    backupCodes: [],
    trustedDevices: SEED_TRUSTED_DEVICES.map((device) => ({ ...device })),
    biometric: false,
    savedLogin: true,
    emails: { security: true, updates: true, tips: false },
    dailyLimit: 0,
    dailyReminder: true,
    lastPasswordChange: new Date(Date.now() - 86 * 24 * 60 * 60 * 1000).toISOString(),
    devices: SEED_DEVICES.map((device) => ({ ...device })),
    deletedPosts: SEED_DELETED_POSTS.map((post) => ({ ...post })),
    personal: {
      name: me?.displayName ?? 'Alex Rivera',
      email: 'alex.rivera@example.com',
      phone: '+351 912 345 678',
      birthday: '1994-05-12',
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Persistence                                                                */
/* -------------------------------------------------------------------------- */

function persistedFields(state: SettingsState): SettingsData {
  const {
    status,
    hydrate,
    updateSetting,
    updatePersonal,
    toggleInList,
    addKeyword,
    removeKeyword,
    removeDevice,
    logoutOtherDevices,
    setBackupCodes,
    removeTrustedDevice,
    restoreDeleted,
    deleteForever,
    clearCache,
    reset,
    ...data
  } = state;
  return data;
}

const canPersist = typeof window !== 'undefined';
let hydrated = false;

/**
 * Only primitive keys come from the server. Lists, devices and the deleted
 * posts stay local until the Worker returns their own endpoints.
 */
function mergeRemote(base: SettingsData, remote: Record<string, unknown>): SettingsData {
  const next: SettingsData = { ...base };
  const target = next as Record<string, unknown>;
  for (const key of Object.keys(base)) {
    const value = remote[key];
    if (value === undefined || value === null || Array.isArray(value)) continue;
    const current = target[key];
    if (typeof value === typeof current && typeof value !== 'object') {
      target[key] = value;
    }
  }
  if (remote.emails && typeof remote.emails === 'object') {
    next.emails = { ...base.emails, ...(remote.emails as Partial<EmailPreferences>) };
  }
  if (remote.personal && typeof remote.personal === 'object') {
    next.personal = { ...base.personal, ...(remote.personal as Partial<PersonalDetails>) };
  }
  return next;
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  ...defaults(),
  status: 'idle',

  hydrate: async () => {
    if (get().status !== 'idle') return;
    const seeded = defaults();
    let saved: Partial<SettingsData> = {};
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) saved = JSON.parse(raw) as Partial<SettingsData>;
    } catch {
      // A corrupt blob starts from the seeds.
    }

    let data: SettingsData = {
      ...seeded,
      ...saved,
      emails: { ...seeded.emails, ...(saved.emails ?? {}) },
      personal: { ...seeded.personal, ...(saved.personal ?? {}) },
      // A saved device from an older build has no client or IP: fill the gaps
      // from the seed with the same id, so Login activity never shows
      // "undefined".
      devices: (Array.isArray(saved.devices) ? saved.devices : seeded.devices).map((device) => ({
        ...SEED_DEVICES.find((seed) => seed.id === device.id),
        ...device,
      })),
      deletedPosts: Array.isArray(saved.deletedPosts) ? saved.deletedPosts : seeded.deletedPosts,
      closeFriends: Array.isArray(saved.closeFriends) ? saved.closeFriends : seeded.closeFriends,
      hideStoryFrom: Array.isArray(saved.hideStoryFrom) ? saved.hideStoryFrom : seeded.hideStoryFrom,
      restricted: Array.isArray(saved.restricted) ? saved.restricted : seeded.restricted,
      commentKeywords: Array.isArray(saved.commentKeywords)
        ? saved.commentKeywords
        : seeded.commentKeywords,
      backupCodes: Array.isArray(saved.backupCodes) ? saved.backupCodes : seeded.backupCodes,
      trustedDevices: Array.isArray(saved.trustedDevices)
        ? saved.trustedDevices
        : seeded.trustedDevices,
    };

    const remote = await loadRemoteSettings();
    if (remote) data = mergeRemote(data, remote);

    set({ ...data, status: 'ready' });
    hydrated = true;
  },

  updateSetting: (key, value) => {
    set({ [key]: value } as unknown as Partial<SettingsState>);
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(persistedFields(get()))).catch(() => {});
    void saveSetting(String(key), value).catch(() => {});
  },

  updatePersonal: (patch) => {
    const personal = { ...get().personal, ...patch };
    set({ personal });
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(persistedFields(get()))).catch(() => {});
    for (const [field, value] of Object.entries(patch)) {
      if (typeof value === 'string') void saveAccountField(field, value).catch(() => {});
    }
    // The profile name is the same field: keep the two stores in step.
    if (patch.name && useProfileStore.getState().users[useProfileStore.getState().me]) {
      useProfileStore.getState().updateUser({ displayName: patch.name });
    }
  },

  toggleInList: (key, username) => {
    const current = get()[key];
    const next = current.includes(username)
      ? current.filter((item) => item !== username)
      : [...current, username];
    set({ [key]: next } as unknown as Partial<SettingsState>);
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(persistedFields(get()))).catch(() => {});
    void saveSetting(key, next).catch(() => {});
  },

  addKeyword: (word) => {
    const clean = word.trim().replace(/^,/, '').toLowerCase();
    if (!clean) return;
    const next = Array.from(new Set([...get().commentKeywords, clean]));
    set({ commentKeywords: next });
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(persistedFields(get()))).catch(() => {});
    void saveSetting('commentKeywords', next).catch(() => {});
  },

  removeKeyword: (word) => {
    const next = get().commentKeywords.filter((item) => item !== word);
    set({ commentKeywords: next });
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(persistedFields(get()))).catch(() => {});
    void saveSetting('commentKeywords', next).catch(() => {});
  },

  removeDevice: (id) => {
    const device = get().devices.find((item) => item.id === id);
    if (!device || device.current) return;
    set({ devices: get().devices.filter((item) => item.id !== id) });
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(persistedFields(get()))).catch(() => {});
    void logOutDeviceRemote(id).catch(() => {});
  },

  logoutOtherDevices: () => {
    set({ devices: get().devices.filter((item) => item.current) });
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(persistedFields(get()))).catch(() => {});
    void logOutOtherDevicesRemote().catch(() => {});
  },

  setBackupCodes: (codes) => {
    set({ backupCodes: codes });
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(persistedFields(get()))).catch(() => {});
  },

  removeTrustedDevice: (id) => {
    set({ trustedDevices: get().trustedDevices.filter((device) => device.id !== id) });
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(persistedFields(get()))).catch(() => {});
  },

  restoreDeleted: (id) => {
    const post = get().deletedPosts.find((item) => item.id === id);
    if (!post) return;
    // The post returns to the profile grid as a normal post.
    useProfileStore.getState().addPost(post.image, post.caption);
    set({ deletedPosts: get().deletedPosts.filter((item) => item.id !== id) });
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(persistedFields(get()))).catch(() => {});
  },

  deleteForever: (id) => {
    set({ deletedPosts: get().deletedPosts.filter((item) => item.id !== id) });
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(persistedFields(get()))).catch(() => {});
  },

  clearCache: () => {
    set({ cacheBytes: 0 });
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(persistedFields(get()))).catch(() => {});
  },

  reset: () => {
    set({ ...defaults(), status: 'ready' });
    AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
  },
}));

if (canPersist) {
  void useSettingsStore.getState().hydrate();
  useSettingsStore.subscribe((state) => {
    if (!hydrated) return;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(persistedFields(state))).catch(() => {});
  });
}

/** Read-only helper for code that is not a component. */
export const settingsStore = useSettingsStore;
