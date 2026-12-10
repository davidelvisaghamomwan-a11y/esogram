/**
 * Account-disabled state.
 *
 * The store is the single source for the four disabled screens and the root
 * guard. It survives a restart in AsyncStorage:
 *
 *   app start -> hydrate() -> /account/disabled if info is present
 *   login 403 -> setDisabled(disabledInfoFromError(...))
 *   appeal    -> submitAppeal() -> POST /account/appeal
 *   decision  -> refreshAppealStatus() -> approved or rejected
 *   logout    -> clearDisabled() -> /login
 *
 * An approved appeal is no longer blocking, so the user can open /login or
 * /feed. A rejected appeal stays blocking.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import {
  demoDisabledInfo,
  isPast,
  type AppealInput,
  type AppealRecord,
  type AppealStatus,
  type DisabledAccountType,
  type DisabledInfo,
} from '@/data/mockDisabled';
import {
  deleteDisabledAccountRemote,
  fetchAccountStatusRemote,
  fetchAppealStatusRemote,
  requestDataDownloadRemote,
  submitAppealRemote,
} from '@/lib/disabledApi';

const STORAGE_KEY = 'instaclone.disabled.account.v1';

type Persisted = {
  info: DisabledInfo | null;
  appeal: AppealRecord | null;
};

type AppealResult = { ok: true; appealId: string } | { ok: false; message: string };

type DisabledState = {
  info: DisabledInfo | null;
  appeal: AppealRecord | null;
  hydrated: boolean;
  busy: boolean;
  error: string | null;

  hydrate: () => Promise<void>;
  setDisabled: (info: DisabledInfo) => void;
  clearDisabled: () => Promise<void>;
  clearError: () => void;
  /** Reads GET /account/status. A missing Worker route is ignored. */
  checkAccountStatus: () => Promise<void>;
  submitAppeal: (
    input: AppealInput,
    options?: { reappeal?: boolean }
  ) => Promise<AppealResult>;
  /** GET the appeal decision and apply it to the page state. */
  refreshAppealStatus: () => Promise<AppealStatus>;
  /**
   * Applies a decision. `refreshAppealStatus` calls it; tests and the mock
   * review tool can call it directly to show the approved/rejected screens.
   */
  setAppealDecision: (status: Exclude<AppealStatus, 'none' | 'pending'>, reason?: string) => void;
  /** Clears the restriction after approval or an expired temporary ban. */
  completeRestore: () => Promise<void>;
  requestDataDownload: (email: string) => Promise<{ ok: boolean; email: string; message?: string }>;
  deleteAccount: () => Promise<boolean>;
};

function persist(info: DisabledInfo | null, appeal: AppealRecord | null) {
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ info, appeal })).catch(() => {});
}

function newAppealId(): string {
  const stamp = Date.now().toString(36).toUpperCase().slice(-6);
  const random = Math.random().toString(36).toUpperCase().slice(2, 6);
  return `APL-${stamp}-${random}`;
}

function normalizeInfo(info: DisabledInfo): DisabledInfo {
  return {
    ...info,
    attemptCount: info.attemptCount ?? 0,
    appealStatus: info.appealStatus ?? 'none',
  };
}

/** Guard: an approved appeal means the account is usable again. */
export function isAccountBlocked(info: DisabledInfo | null): boolean {
  return Boolean(info && info.appealStatus !== 'approved');
}

export const useDisabledStore = create<DisabledState>((set, get) => ({
  info: null,
  appeal: null,
  hydrated: false,
  busy: false,
  error: null,

  hydrate: async () => {
    if (get().hydrated) return;
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<Persisted>;
        set({
          info: saved.info ? normalizeInfo(saved.info) : null,
          appeal: saved.appeal ?? null,
        });
      }
    } catch {
      // A corrupt blob starts with no restriction.
    }
    set({ hydrated: true });
  },

  setDisabled: (info) => {
    const next = normalizeInfo(info);
    set({ info: next, appeal: get().appeal ?? null, error: null });
    persist(next, get().appeal);
  },

  clearDisabled: async () => {
    set({ info: null, appeal: null, busy: false, error: null });
    await AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
  },

  clearError: () => set({ error: null }),

  checkAccountStatus: async () => {
    const result = await fetchAccountStatusRemote();
    if (!result.ok || !result.data.disabled) return;
    const source = result.data.info ?? result.data.account ?? {};
    const type = (source.type ?? 'temporary') as DisabledAccountType;
    const demo = demoDisabledInfo(type, source.username);
    const next = normalizeInfo({
      ...demo,
      ...source,
      type,
      id: source.id ?? demo.id,
      username: source.username ?? demo.username,
      reason: source.reason ?? demo.reason,
      disabledAt: source.disabledAt ?? demo.disabledAt,
      restoreAt: source.restoreAt ?? demo.restoreAt,
      appealDeadline: source.appealDeadline ?? demo.appealDeadline,
      dataRemovalAt: source.dataRemovalAt ?? demo.dataRemovalAt,
      appealStatus: (source.appealStatus ?? 'none') as AppealStatus,
      attemptCount: source.attemptCount ?? 0,
    });
    set({ info: next });
    persist(next, get().appeal);
  },

  submitAppeal: async (input, options) => {
    const current = get().info;
    const demo = demoDisabledInfo('temporary', input.username);
    const info = current ? normalizeInfo(current) : demo;

    if (info.appealStatus === 'pending') {
      return { ok: false, message: 'Your appeal is already under review.' };
    }
    if (info.appealStatus === 'approved') {
      return { ok: false, message: 'This account is already restored.' };
    }
    if (info.type === 'self' || info.type === 'suspended') {
      return { ok: false, message: 'This account does not need an appeal.' };
    }
    if (info.appealStatus === 'rejected' && !options?.reappeal) {
      return { ok: false, message: 'Send a new appeal only when you have new evidence.' };
    }
    if (isPast(info.appealDeadline) && info.appealStatus !== 'rejected') {
      return { ok: false, message: 'The 30-day appeal window has closed.' };
    }

    set({ busy: true, error: null });
    const id = newAppealId();
    const submittedAt = new Date().toISOString();
    const result = await submitAppealRemote(
      { ...info, username: input.username || info.username },
      input,
      id
    );
    if (!result.ok) {
      set({ busy: false, error: result.message });
      return result;
    }

    const appealId = result.data.appealId ?? result.data.id ?? id;
    const attempts = info.attemptCount + 1;
    const appeal: AppealRecord = {
      id: appealId,
      status: 'pending',
      submittedAt: result.data.submittedAt ?? submittedAt,
      explanation: input.explanation.trim(),
      attempts,
      attachments: {
        idFront: Boolean(input.idFront),
        idBack: Boolean(input.idBack),
        proof: Boolean(input.proof),
      },
    };
    const next: DisabledInfo = {
      ...info,
      username: input.username || info.username,
      fullName: input.fullName.trim(),
      email: input.email.trim(),
      appealStatus: 'pending',
      appealId,
      appealSubmittedAt: appeal.submittedAt,
      decisionAt: undefined,
      decisionReason: undefined,
      attemptCount: attempts,
    };
    set({ info: next, appeal, busy: false, error: null });
    persist(next, appeal);
    return { ok: true, appealId };
  },

  refreshAppealStatus: async () => {
    const info = get().info;
    if (!info?.appealId) return info?.appealStatus ?? 'none';
    set({ busy: true });
    const result = await fetchAppealStatusRemote(info.appealId);
    set({ busy: false });
    if (!result.ok || !result.data.status) return info.appealStatus;
    const status = result.data.status;
    if (status === 'approved' || status === 'rejected') {
      get().setAppealDecision(status, result.data.reason);
    }
    return status;
  },

  setAppealDecision: (status, reason) => {
    const info = get().info;
    if (!info) return;
    const decisionAt = new Date().toISOString();
    const next: DisabledInfo = {
      ...info,
      appealStatus: status,
      decisionAt,
      decisionReason:
        status === 'rejected'
          ? reason ?? 'This account still breaks the Community Guidelines.'
          : undefined,
    };
    const appeal = get().appeal
      ? {
          ...get().appeal!,
          status,
          decidedAt: decisionAt,
          reason: next.decisionReason,
        }
      : null;
    set({ info: next, appeal });
    persist(next, appeal);
  },

  completeRestore: async () => {
    await get().clearDisabled();
  },

  requestDataDownload: async (email) => {
    const result = await requestDataDownloadRemote(email);
    if (!result.ok) return { ok: false, email, message: result.message };
    return { ok: true, email: result.data.email };
  },

  deleteAccount: async () => {
    const result = await deleteDisabledAccountRemote();
    if (!result.ok) return false;
    await get().clearDisabled();
    return true;
  },
}));
