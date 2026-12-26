/**
 * Safety state (Zustand + AsyncStorage).
 *
 * This store owns the safety record: reports and the
 * Safety Center choices that have no other home.
 *
 * The existing social lists stay where they already live, so nothing is
 * duplicated:
 *   blocked     profileStore.blocked        (feed, comments and profile read it)
 *   restricted  settingsStore.restricted    (comment approval reads it)
 *   muted       notificationStore.mutedUsers
 * The `block`, `unblock`, `restrict`, `unrestrict`, `mute` and `unmute`
 * actions here write through to those stores and to the Worker, so a screen can
 * import one safety module and still change the real list.
 *
 * Actions write, in this order: Zustand → AsyncStorage → API (404 stands).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { useNotificationStore } from '@/store/notificationStore';
import { useBlockedStore } from '@/store/blockedStore';
import { useProfileStore } from '@/store/profileStore';
import { useSettingsStore } from '@/store/settingsStore';
import {
  SEED_REPORTS,
  type ReportReasonId,
  type ReportType,
  type SafetyAudience,
  type SafetyReport,
  type SensitiveLevel,
} from '@/lib/mockSafety';
import {
  saveSafetySetting,
  submitReport,
  unblockUser as unblockRemote,
} from '@/lib/safetyApi';
import { loadRemoteSettings, saveSetting } from '@/lib/settingsApi';

export type MuteKind = 'posts' | 'stories' | 'notes';

type SafetyState = {
  reports: SafetyReport[];
  sensitiveContent: SensitiveLevel;
  messagesFrom: SafetyAudience;
  mutedPosts: string[];
  mutedStories: string[];
  mutedNotes: string[];
  status: 'idle' | 'ready';

  hydrate: () => Promise<void>;
  /** POST /api/reports, also hides the content for you. */
  report: (input: {
    type: ReportType;
    targetId: string;
    reason: ReportReasonId;
    reasonLabel: string;
    subReason: string;
    details: string;
    hasScreenshot: boolean;
    blockNow: boolean;
    muteNow: boolean;
  }) => Promise<SafetyReport>;
  hasReported: (type: ReportType, targetId: string) => boolean;

  block: (username: string) => void;
  unblock: (username: string) => void;
  restrict: (username: string) => void;
  unrestrict: (username: string) => void;
  mute: (username: string) => void;
  unmute: (username: string) => void;
  toggleMute: (kind: MuteKind, username: string) => void;
  isMuted: (kind: MuteKind, username: string) => boolean;

  setSensitiveContent: (value: SensitiveLevel) => void;
  setMessagesFrom: (value: SafetyAudience) => void;
  reset: () => void;
};

const STORAGE_KEY = 'instaclone.safety.v1';

function newId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function defaults() {
  return {
    reports: SEED_REPORTS,
    sensitiveContent: 'limit' as SensitiveLevel,
    messagesFrom: 'everyone' as SafetyAudience,
    mutedPosts: [] as string[],
    mutedStories: [] as string[],
    mutedNotes: [] as string[],
  };
}

function persisted(state: SafetyState) {
  return {
    reports: state.reports,
    sensitiveContent: state.sensitiveContent,
    messagesFrom: state.messagesFrom,
    mutedPosts: state.mutedPosts,
    mutedStories: state.mutedStories,
    mutedNotes: state.mutedNotes,
  };
}

function save(state: SafetyState) {
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(persisted(state))).catch(() => {});
}

export const useSafetyStore = create<SafetyState>((set, get) => ({
  ...defaults(),
  status: 'idle',

  hydrate: async () => {
    if (get().status === 'ready') return;
    let local: Partial<ReturnType<typeof defaults>> = {};
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) local = JSON.parse(raw) as Partial<ReturnType<typeof defaults>>;
    } catch {
      // A broken record falls back to the seeds.
    }
    // The account row is authoritative; the local copy covers offline use.
    const remote = await loadRemoteSettings();
    const pick = <T,>(value: unknown, fallback: T): T =>
      value === undefined || value === null ? fallback : (value as T);
    const sensitive = pick(remote?.sensitiveContent, local.sensitiveContent);
    const from = pick(remote?.messagesFrom, local.messagesFrom);
    const mutedPosts = pick(remote?.mutedPosts, local.mutedPosts);
    const mutedStories = pick(remote?.mutedStories, local.mutedStories);
    const mutedNotes = pick(remote?.mutedNotes, local.mutedNotes);
    const next = {
      reports: Array.isArray(local.reports) ? local.reports : SEED_REPORTS,
      sensitiveContent: sensitive === 'limit_more' ? 'limit_more' as const : 'limit' as const,
      messagesFrom:
        from === 'followers' || from === 'off' ? from : 'everyone' as const,
      mutedPosts: Array.isArray(mutedPosts) ? mutedPosts : [],
      mutedStories: Array.isArray(mutedStories) ? mutedStories : [],
      mutedNotes: Array.isArray(mutedNotes) ? mutedNotes : [],
    };
    set({ ...next, status: 'ready' });
  },

  report: async (input) => {
    const record: SafetyReport = {
      id: newId('report'),
      type: input.type,
      targetId: input.targetId,
      reason: input.reason,
      reasonLabel: input.reasonLabel,
      subReason: input.subReason,
      details: input.details.trim(),
      hasScreenshot: input.hasScreenshot,
      blocked: input.blockNow,
      muted: input.muteNow,
      createdAt: new Date().toISOString(),
      status: 'reviewing',
    };
    set((state) => ({ reports: [record, ...state.reports] }));
    save(get());
    const result = await submitReport({
      type: input.type,
      targetId: input.targetId,
      reason: input.reason,
      subReason: input.subReason,
      details: input.details,
      hasScreenshot: input.hasScreenshot,
      blocked: input.blockNow,
      muted: input.muteNow,
    });
    if (!result.ok) {
      set((state) => ({ reports: state.reports.filter((item) => item.id !== record.id) }));
      save(get());
      throw new Error(result.message || 'Could not send report. Try again.');
    }
    return record;
  },

  hasReported: (type, targetId) =>
    get().reports.some((item) => item.type === type && item.targetId === targetId),

  block: (username) => {
    useBlockedStore.getState().blockUser(username, { reason: 'Other', alsoUnfollow: true });
  },

  unblock: (username) => {
    useProfileStore.getState().unblock(username);
    void unblockRemote(username).catch(() => {});
  },

  restrict: (username) => {
    const current = useSettingsStore.getState().restricted;
    if (!current.includes(username)) {
      useSettingsStore.getState().toggleInList('restricted', username);
    }
  },

  unrestrict: (username) => {
    const current = useSettingsStore.getState().restricted;
    if (current.includes(username)) {
      useSettingsStore.getState().toggleInList('restricted', username);
    }
  },

  mute: (username) => {
    useNotificationStore.getState().muteUser(username);
  },

  unmute: (username) => {
    useNotificationStore.getState().unmuteUser(username);
  },

  toggleMute: (kind, username) => {
    const key = kind === 'posts' ? 'mutedPosts' : kind === 'stories' ? 'mutedStories' : 'mutedNotes';
    const current = get()[key];
    const next = current.includes(username)
      ? current.filter((item) => item !== username)
      : [...current, username];
    set({ [key]: next } as unknown as Partial<SafetyState>);
    save(get());
    void saveSetting(key, next).catch(() => {});
  },

  isMuted: (kind, username) => {
    const key = kind === 'posts' ? 'mutedPosts' : kind === 'stories' ? 'mutedStories' : 'mutedNotes';
    return get()[key].includes(username);
  },

  setSensitiveContent: (value) => {
    set({ sensitiveContent: value });
    save(get());
    void saveSafetySetting('sensitiveContent', value).catch(() => {});
  },

  setMessagesFrom: (value) => {
    set({ messagesFrom: value });
    save(get());
    void saveSafetySetting('messagesFrom', value).catch(() => {});
  },

  reset: () => {
    set({ ...defaults(), status: 'ready' });
    AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
  },
}));
