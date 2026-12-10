/**
 * Account suspended / restricted state.
 *
 * One store owns:
 *   - `active | suspended | restricted`
 *   - the suspended or restricted information row
 *   - the appeal and its decision
 *   - the violation history
 *   - the public status of other accounts
 *
 * The root guard blocks every route while a real suspension is active. A
 * restriction leaves navigation working, but `guardRestrictedAction` stops the
 * blocked mutations. `preview` states come from a direct deep link and never
 * lock the rest of the app.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import * as SecureStore from 'expo-secure-store';
import { create } from 'zustand';
import {
  DEMO_PUBLIC_STATUSES,
  demoRestrictedInfo,
  demoSuspendedInfo,
  demoViolations,
  formatShortDate,
  isPast,
  type AppealInput,
  type AppealRecord,
  type AppealStatus,
  type PublicAccountStanding,
  type RestrictedAction,
  type RestrictedInfo,
  type SuspendedInfo,
  type SuspendedStatus,
  type Violation,
} from '@/data/mockSuspended';
import {
  fetchAccountStateRemote,
  fetchAppealDecisionRemote,
  requestDataDownloadRemote,
  submitAppealRemote,
} from '@/lib/suspendedApi';
import { signOut } from '@/lib/api';

const STORAGE_KEY = 'instaclone.account.suspended.v1';

type Persisted = {
  status: SuspendedStatus;
  suspendedInfo: SuspendedInfo | null;
  restrictedInfo: RestrictedInfo | null;
  appeal: AppealRecord | null;
  violations: Violation[];
  publicStatuses: Record<string, PublicAccountStanding>;
  bannerDismissedOn: string | null;
  preview: boolean;
};

type AppealResult = { ok: true; appeal: AppealRecord } | { ok: false; message: string };

export type RestrictedToast = {
  id: number;
  message: string;
  tone: 'warning' | 'success';
  action?: RestrictedAction;
};

type SuspendedState = {
  status: SuspendedStatus;
  suspendedInfo: SuspendedInfo | null;
  restrictedInfo: RestrictedInfo | null;
  appeal: AppealRecord | null;
  violations: Violation[];
  publicStatuses: Record<string, PublicAccountStanding>;
  bannerDismissedOn: string | null;
  preview: boolean;
  hydrated: boolean;
  checking: boolean;
  busy: boolean;
  error: string | null;
  toast: RestrictedToast | null;

  hydrate: () => Promise<void>;
  checkAccountStatus: () => Promise<void>;
  seedPreview: (kind: 'suspended' | 'restricted', type?: 'temporary' | 'permanent') => void;
  setSuspended: (info: SuspendedInfo, options?: { preview?: boolean }) => void;
  setRestricted: (info: RestrictedInfo, options?: { preview?: boolean }) => void;
  submitAppeal: (input: AppealInput, options?: { reappeal?: boolean }) => Promise<AppealResult>;
  refreshAppealStatus: () => Promise<AppealStatus>;
  setAppealDecision: (
    status: Exclude<AppealStatus, 'none' | 'pending'>,
    reason?: string
  ) => void;
  completeRestore: () => Promise<void>;
  dismissBannerForToday: () => Promise<void>;
  shouldShowBanner: () => boolean;
  isActionBlocked: (action: RestrictedAction) => boolean;
  showActionRestricted: (action: RestrictedAction) => void;
  showToast: (message: string, tone?: 'warning' | 'success') => void;
  clearToast: () => void;
  requestDownload: (email: string) => Promise<{ ok: boolean; email: string; message?: string }>;
  logout: () => Promise<void>;
  clearError: () => void;
  reset: () => Promise<void>;
};

function todayKey(): string {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`;
}

function defaultPublicStatuses(): Record<string, PublicAccountStanding> {
  return { ...DEMO_PUBLIC_STATUSES };
}

function persist(state: Persisted) {
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state)).catch(() => {});
}

function snapshot(state: SuspendedState): Persisted {
  return {
    status: state.status,
    suspendedInfo: state.suspendedInfo,
    restrictedInfo: state.restrictedInfo,
    appeal: state.appeal,
    violations: state.violations,
    publicStatuses: state.publicStatuses,
    bannerDismissedOn: state.bannerDismissedOn,
    preview: state.preview,
  };
}

function save(get: () => SuspendedState) {
  persist(snapshot(get()));
}

/** The root guard uses this. Preview states never lock the app. */
export function isSuspensionBlocking(info: SuspendedInfo | null, preview = false): boolean {
  return Boolean(info && !preview);
}

/** A restricted account can browse, but these mutations stay closed. */
export function isRestrictionBlocking(
  status: SuspendedStatus,
  info: RestrictedInfo | null,
  preview = false
): boolean {
  return status === 'restricted' && Boolean(info) && !preview;
}

export function publicStandingFor(username: string): PublicAccountStanding | null {
  return useSuspendedStore.getState().publicStatuses[username] ?? null;
}

function validSuspended(value: unknown): SuspendedInfo | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Partial<SuspendedInfo>;
  return row.id && row.reason ? (row as SuspendedInfo) : null;
}

function validRestricted(value: unknown): RestrictedInfo | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Partial<RestrictedInfo>;
  return row.restrictedUntil && Array.isArray(row.blockedActions)
    ? (row as RestrictedInfo)
    : null;
}

export const useSuspendedStore = create<SuspendedState>((set, get) => ({
  status: 'active',
  suspendedInfo: null,
  restrictedInfo: null,
  appeal: null,
  violations: demoViolations(),
  publicStatuses: defaultPublicStatuses(),
  bannerDismissedOn: null,
  preview: false,
  hydrated: false,
  checking: false,
  busy: false,
  error: null,
  toast: null,

  hydrate: async () => {
    if (get().hydrated) return;
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<Persisted>;
        const status: SuspendedStatus =
          saved.status === 'suspended' || saved.status === 'restricted' ? saved.status : 'active';
        // An expired temporary suspension or restriction is active again.
        const suspendedInfo = validSuspended(saved.suspendedInfo);
        const restrictedInfo = validRestricted(saved.restrictedInfo);
        const expiredSuspension =
          status === 'suspended' &&
          suspendedInfo?.type === 'temporary' &&
          isPast(suspendedInfo.restoreAt);
        const expiredRestriction =
          status === 'restricted' && restrictedInfo && isPast(restrictedInfo.restrictedUntil);
        set({
          status: expiredSuspension || expiredRestriction ? 'active' : status,
          suspendedInfo: expiredSuspension ? null : suspendedInfo,
          restrictedInfo: expiredRestriction ? null : restrictedInfo,
          appeal: saved.appeal ?? null,
          violations:
            Array.isArray(saved.violations) && saved.violations.length
              ? saved.violations
              : demoViolations(),
          publicStatuses: {
            ...defaultPublicStatuses(),
            ...(saved.publicStatuses ?? {}),
          },
          bannerDismissedOn: saved.bannerDismissedOn ?? null,
          preview: Boolean(saved.preview),
        });
      } else {
        set({ violations: demoViolations(), publicStatuses: defaultPublicStatuses() });
      }
    } catch {
      set({ violations: demoViolations(), publicStatuses: defaultPublicStatuses() });
    }
    set({ hydrated: true });
  },

  checkAccountStatus: async () => {
    if (get().checking) return;
    set({ checking: true });
    try {
      const result = await fetchAccountStateRemote();
      if (!result.ok) {
        set({ checking: false, error: result.message });
        return;
      }
      if (result.offline) {
        set({ checking: false });
        return;
      }
      const current = get();
      if (result.data.status === 'active') {
        // A direct deep-link preview must stay on screen. A real local block is
        // cleared only when the server explicitly says the account is active.
        if (current.preview) {
          set({ checking: false });
          return;
        }
        set({
          status: 'active',
          suspendedInfo: null,
          restrictedInfo: null,
          preview: false,
          checking: false,
          error: null,
        });
        save(get);
        return;
      }

      const appeal = result.data.appeal ?? current.appeal;
      if (result.data.status === 'suspended' && result.data.suspended) {
        set({
          status: 'suspended',
          suspendedInfo: { ...result.data.suspended, username: current.suspendedInfo?.username ?? result.data.suspended.username },
          restrictedInfo: null,
          appeal,
          preview: false,
          checking: false,
          error: null,
        });
      } else if (result.data.status === 'restricted' && result.data.restricted) {
        set({
          status: 'restricted',
          restrictedInfo: result.data.restricted,
          suspendedInfo: null,
          appeal,
          preview: false,
          checking: false,
          error: null,
        });
      }
      save(get);
    } catch (error) {
      set({
        checking: false,
        error: error instanceof Error ? error.message : 'Could not load account status.',
      });
    }
  },

  seedPreview: (kind, type = 'temporary') => {
    if (kind === 'suspended') {
      set({
        status: 'suspended',
        suspendedInfo: demoSuspendedInfo(type),
        restrictedInfo: null,
        preview: true,
        error: null,
      });
    } else {
      set({
        status: 'restricted',
        restrictedInfo: demoRestrictedInfo(),
        suspendedInfo: null,
        preview: true,
        error: null,
      });
    }
    save(get);
  },

  setSuspended: (info, options) => {
    set({
      status: 'suspended',
      suspendedInfo: info,
      restrictedInfo: null,
      preview: options?.preview ?? false,
      error: null,
    });
    save(get);
  },

  setRestricted: (info, options) => {
    set({
      status: 'restricted',
      restrictedInfo: info,
      suspendedInfo: null,
      preview: options?.preview ?? false,
      error: null,
    });
    save(get);
  },

  submitAppeal: async (input, options) => {
    const current = get();
    if (current.appeal?.status === 'pending') {
      return { ok: false, message: 'Appeal already submitted and under review.' };
    }
    if (current.appeal?.status === 'approved') {
      return { ok: false, message: 'Your account has already been restored.' };
    }
    if (current.appeal?.status === 'rejected' && !options?.reappeal) {
      return {
        ok: false,
        message: 'A new appeal needs new evidence. Open the status page to send one.',
      };
    }
    if (input.explanation.trim().length < 50) {
      return { ok: false, message: 'Explain the mistake in at least 50 characters.' };
    }
    if (!input.agreed) {
      return { ok: false, message: 'Agree to the Community Guidelines before you submit.' };
    }
    if (!input.idFront || !input.idBack) {
      return { ok: false, message: 'Attach the front and back of your government ID.' };
    }

    set({ busy: true, error: null });
    const result = await submitAppealRemote(input);
    if (!result.ok) {
      set({ busy: false, error: result.message });
      return result;
    }

    const appeal = result.data;
    const role = current.restrictedInfo ? 'restricted' : 'suspended';
    if (role === 'restricted') {
      set({
        status: 'restricted',
        restrictedInfo: current.restrictedInfo,
        appeal,
        busy: false,
        error: null,
      });
    } else {
      set({
        status: 'suspended',
        suspendedInfo: current.suspendedInfo ?? demoSuspendedInfo('temporary', input.username),
        appeal,
        busy: false,
        error: null,
      });
    }
    save(get);
    return { ok: true, appeal };
  },

  refreshAppealStatus: async () => {
    const current = get();
    if (!current.appeal?.id) return current.appeal?.status ?? 'none';
    set({ busy: true });
    const result = await fetchAppealDecisionRemote(current.appeal.id);
    set({ busy: false });
    if (!result.ok || !result.data) return current.appeal.status;
    const next = result.data;
    set({ appeal: next });
    if (next.status === 'approved' || next.status === 'rejected') {
      get().setAppealDecision(next.status, next.reason);
    }
    return next.status;
  },

  setAppealDecision: (status, reason) => {
    const current = get();
    const previous = current.appeal;
    if (!previous) return;
    const reviewedAt = new Date().toISOString();
    set({
      appeal: {
        ...previous,
        status,
        reviewedAt,
        reason:
          status === 'rejected'
            ? reason ?? 'The content still breaks the Community Guidelines.'
            : previous.reason,
      },
      error: null,
    });
    save(get);
  },

  completeRestore: async () => {
    set({
      status: 'active',
      suspendedInfo: null,
      restrictedInfo: null,
      preview: false,
      error: null,
      toast: {
        id: Date.now(),
        message: 'Welcome back! Your account is active again.',
        tone: 'success',
      },
    });
    await AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
    await SecureStore.deleteItemAsync('instaclone.appeal.draft.v1').catch(() => {});
  },

  dismissBannerForToday: async () => {
    set({ bannerDismissedOn: todayKey() });
    save(get);
  },

  shouldShowBanner: () => {
    const current = get();
    return (
      current.status === 'restricted' &&
      Boolean(current.restrictedInfo) &&
      !current.preview &&
      current.bannerDismissedOn !== todayKey()
    );
  },

  isActionBlocked: (action) => {
    const current = get();
    if (!isRestrictionBlocking(current.status, current.restrictedInfo, current.preview)) {
      return false;
    }
    return current.restrictedInfo?.blockedActions.includes(action) ?? false;
  },

  showActionRestricted: (action) => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    const until = get().restrictedInfo?.restrictedUntil;
    set({
      toast: {
        id: Date.now(),
        action,
        tone: 'warning',
        message: `This action is restricted until ${formatShortDate(until)}.`,
      },
    });
  },

  showToast: (message, tone = 'success') => {
    set({ toast: { id: Date.now(), message, tone } });
  },

  clearToast: () => set({ toast: null }),

  requestDownload: async (email) => {
    const result = await requestDataDownloadRemote(email);
    if (!result.ok) return { ok: false, email, message: result.message };
    return { ok: true, email: result.data.email };
  },

  logout: async () => {
    await signOut().catch(() => {});
    await SecureStore.deleteItemAsync('instaclone.appeal.draft.v1').catch(() => {});
    set({
      status: 'active',
      suspendedInfo: null,
      restrictedInfo: null,
      appeal: null,
      preview: false,
      toast: null,
      error: null,
    });
    await AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
  },

  clearError: () => set({ error: null }),

  reset: async () => {
    set({
      status: 'active',
      suspendedInfo: null,
      restrictedInfo: null,
      appeal: null,
      preview: false,
      bannerDismissedOn: null,
      toast: null,
      error: null,
    });
    await AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
    await SecureStore.deleteItemAsync('instaclone.appeal.draft.v1').catch(() => {});
  },
}));
