/**
 * Safety state (Zustand + AsyncStorage).
 *
 * This store owns the safety record: reports, violations, appeals and the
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
  SEED_VIOLATIONS,
  type Appeal,
  type AppealStatus,
  type ReportReasonId,
  type ReportType,
  type SafetyAudience,
  type SafetyReport,
  type SensitiveLevel,
  type Violation,
} from '@/lib/mockSafety';
import {
  saveSafetySetting,
  submitAppeal,
  submitReport,
  unblockUser as unblockRemote,
} from '@/lib/safetyApi';

export type MuteKind = 'posts' | 'stories' | 'notes';

type SafetyState = {
  reports: SafetyReport[];
  appeals: Appeal[];
  violations: Violation[];
  sensitiveContent: SensitiveLevel;
  messagesFrom: SafetyAudience;
  mutedPosts: string[];
  mutedStories: string[];
  mutedNotes: string[];
  status: 'idle' | 'ready';

  hydrate: () => Promise<void>;
  /** POST /report, also hides the content for you. */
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
  }) => SafetyReport;
  /** POST /appeal. The mock review approves it after a few seconds. */
  appeal: (violationId: string, message: string, hasAttachment: boolean) => Appeal;
  decideAppeal: (appealId: string, status: AppealStatus) => void;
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
    appeals: [] as Appeal[],
    violations: SEED_VIOLATIONS,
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
    appeals: state.appeals,
    violations: state.violations,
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
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<ReturnType<typeof defaults>>;
        set({
          reports: Array.isArray(saved.reports) ? saved.reports : SEED_REPORTS,
          appeals: Array.isArray(saved.appeals) ? saved.appeals : [],
          violations: Array.isArray(saved.violations) ? saved.violations : SEED_VIOLATIONS,
          sensitiveContent: saved.sensitiveContent === 'limit_more' ? 'limit_more' : 'limit',
          messagesFrom:
            saved.messagesFrom === 'followers' || saved.messagesFrom === 'off'
              ? saved.messagesFrom
              : 'everyone',
          mutedPosts: Array.isArray(saved.mutedPosts) ? saved.mutedPosts : [],
          mutedStories: Array.isArray(saved.mutedStories) ? saved.mutedStories : [],
          mutedNotes: Array.isArray(saved.mutedNotes) ? saved.mutedNotes : [],
        });
      }
    } catch {
      // A broken record falls back to the seeds.
    }
    set({ status: 'ready' });
  },

  report: (input) => {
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
    void submitReport({
      type: input.type,
      targetId: input.targetId,
      reason: input.reason,
      subReason: input.subReason,
      details: input.details,
      hasScreenshot: input.hasScreenshot,
      blocked: input.blockNow,
      muted: input.muteNow,
    }).catch(() => {});
    return record;
  },

  appeal: (violationId, message, hasAttachment) => {
    const record: Appeal = {
      id: newId('appeal'),
      violationId,
      message: message.trim(),
      hasAttachment,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    set((state) => ({ appeals: [record, ...state.appeals.filter((item) => item.violationId !== violationId)] }));
    save(get());
    void submitAppeal({ violationId, message, hasAttachment }).catch(() => {});
    // Mock review: the Worker route is not live, so a local review approves the
    // appeal after a few seconds. This makes the restored state reachable in
    // the demo. Delete this timer when POST /appeal returns a real status.
    setTimeout(() => get().decideAppeal(record.id, 'approved'), 9000);
    return record;
  },

  decideAppeal: (appealId, status) => {
    const appeal = get().appeals.find((item) => item.id === appealId);
    if (!appeal) return;
    set((state) => ({
      appeals: state.appeals.map((item) => (item.id === appealId ? { ...item, status } : item)),
      violations:
        status === 'approved'
          ? state.violations.map((item) =>
              item.id === appeal.violationId ? { ...item, status: 'restored' } : item
            )
          : state.violations,
    }));
    save(get());
    if (status === 'approved') {
      const violation = get().violations.find((item) => item.id === appeal.violationId);
      useNotificationStore.getState().receive({
        id: `appeal-${appealId}`,
        kind: 'system',
        text: 'Your appeal was approved',
        detail: violation
          ? `Your ${violation.kind} was restored.`
          : 'The removed content was restored.',
        at: new Date().toISOString(),
        read: false,
        systemTarget: '/settings/appeal',
      });
    }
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
