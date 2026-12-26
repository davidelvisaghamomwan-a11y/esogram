/**
 * Meta Verified state (Zustand + AsyncStorage).
 *
 * One store answers every verification question in the app:
 *   - `status`        none / pending / approved / rejected
 *   - `request`       what was sent, and when
 *   - `subscription`  plan, method, next charge
 *   - `receipts`      one row per charge, newest first
 *
 * The blue tick is `isVerified`, and it is true only while a subscription is
 * active. Subscribe sets it, cancel clears it, and the profile header reads the
 * same flag, so the tick appears the moment the payment succeeds.
 *
 * The Worker has no verified routes yet (`lib/verifiedApi.ts`), so each action
 * changes the device state first and then fires the request in the background.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { onAuthStateChanged } from 'firebase/auth';
import { create } from 'zustand';
import { auth } from '@/lib/firebase';
import {
  nextRenewal,
  VERIFIED_PRICES,
  type PaymentMethodId,
  type VerifiedPlanId,
  type VerifiedReceipt,
  type VerifiedRequest,
  type VerifiedStatus,
  type VerifiedSubscription,
  type VerifiedType,
} from '@/data/mockVerified';
import {
  cancelVerification,
  fetchVerificationStatus,
  submitVerificationAppeal,
  submitVerificationRequest,
  subscribeVerification,
  updateVerifiedPayment,
} from '@/lib/verifiedApi';
import { clearIdDocuments } from '@/lib/verifiedVault';
import { useProfileStore } from '@/store/profileStore';

const STORAGE_KEY_PREFIX = 'esogram.verified.v2:';
const LEGACY_STORAGE_KEY = 'instaclone.verified.v1';
const canPersist = typeof window !== 'undefined';

type VerifiedData = {
  status: VerifiedStatus;
  request: VerifiedRequest | null;
  subscription: VerifiedSubscription | null;
  receipts: VerifiedReceipt[];
  /** Why the last review said no. Empty for the other statuses. */
  rejectionReason: string;
  /** The text sent with an appeal, kept for the record. */
  appeal: string;
  isVerified: boolean;
  /** Staff accounts (administrator and platform moderators) are verified automatically. */
  isStaff: boolean;
  /** meta for a paid badge, legacy for the free route or seed data. */
  verifiedType: VerifiedType;
  /** ISO time the badge started. Null while not verified. */
  verifiedAt: string | null;
  /** ISO time the paid subscription ends. Null for a legacy badge. */
  subscriptionEnd: string | null;
};

type VerifiedState = VerifiedData & {
  statusReady: boolean;
  hydrate: () => Promise<void>;
  /** POST /verified/request. The device state changes even when offline. */
  requestVerification: (request: VerifiedRequest) => Promise<{ offline: boolean }>;
  /** Withdraw a request that is still under review. */
  cancelRequest: () => void;
  /** POST /verified/subscribe. Sets the tick at once. */
  subscribe: (
    plan: VerifiedPlanId,
    method: PaymentMethodId,
    last4?: string
  ) => Promise<{ offline: boolean }>;
  /** Update payment: no charge and no new receipt. */
  updatePayment: (method: PaymentMethodId, last4?: string) => void;
  /** POST /verified/cancel. Removes the tick. */
  cancelSubscription: () => void;
  /** POST /verified/appeal. A rejected request returns to review. */
  fileAppeal: (text: string) => void;
  refreshStatus: () => Promise<VerifiedStatus>;
  reset: () => void;
};

function defaults(): VerifiedData {
  return {
    status: 'none',
    request: null,
    subscription: null,
    receipts: [],
    rejectionReason: '',
    appeal: '',
    isVerified: false,
    isStaff: false,
    verifiedType: 'none',
    verifiedAt: null,
    subscriptionEnd: null,
  };
}

function dataOf(state: VerifiedState): VerifiedData {
  const {
    statusReady,
    hydrate,
    requestVerification,
    cancelRequest,
    subscribe,
    updatePayment,
    cancelSubscription,
    fileAppeal,
    refreshStatus,
    reset,
    ...data
  } = state;
  return data;
}

function persist(state: VerifiedState) {
  const uid = auth?.currentUser?.uid ?? null;
  if (!uid || !canPersist) return;
  AsyncStorage.setItem(STORAGE_KEY_PREFIX + uid, JSON.stringify(dataOf(state))).catch(() => {});
}

/** Reads a saved blob for one account. A broken blob starts unverified. */
function sanitizeVerified(saved: Partial<VerifiedData> | null | undefined): VerifiedData {
  let data = defaults();
  if (!saved) return data;
  data = { ...data, ...saved };
  // A half-written blob must not claim a badge without a subscription
  // or a legacy review approval.
  data.isVerified = Boolean(
    saved.isVerified && (saved.subscription || saved.verifiedType === 'legacy')
  );
  data.receipts = Array.isArray(saved.receipts) ? saved.receipts : [];
  data.isStaff = Boolean(saved.isStaff);
  data.verifiedType = data.isVerified
    ? saved.verifiedType ?? (saved.subscription ? 'meta' : 'legacy')
    : 'none';
  data.verifiedAt = data.isVerified
    ? saved.verifiedAt ?? data.subscription?.startedAt ?? null
    : null;
  data.subscriptionEnd = data.isVerified
    ? data.subscription?.renewsAt ?? saved.subscriptionEnd ?? null
    : null;
  return data;
}

let hydratedUid: string | null | undefined;
let hydrationGeneration = 0;
let initialHydrationComplete = false;

/** Loads one account's local verification cache. Never shared between accounts. */
async function loadForAccount(uid: string | null): Promise<void> {
  const generation = ++hydrationGeneration;
  hydratedUid = uid;
  let data = defaults();
  if (uid && canPersist) {
    try {
      await AsyncStorage.removeItem(LEGACY_STORAGE_KEY).catch(() => {});
      const raw = await AsyncStorage.getItem(STORAGE_KEY_PREFIX + uid);
      if (generation !== hydrationGeneration) return;
      if (raw) data = sanitizeVerified(JSON.parse(raw) as Partial<VerifiedData>);
    } catch {
      // A corrupt blob starts unverified.
    }
  }
  if (generation !== hydrationGeneration) return;
  useVerifiedStore.setState({ ...data, statusReady: true });
}

// Kept for callers that wait for hydration after a login. The account listener
// below reloads the store whenever the signed-in account changes.
const hydrateForCurrentAccount = async () => {
  await loadForAccount(auth?.currentUser?.uid ?? null);
};

/** The profile badge and the feed read the profile user, so keep it in step. */
function syncProfile(verified: boolean) {
  const profile = useProfileStore.getState();
  if (profile.users[profile.me]) profile.updateUser({ isVerified: verified });
}

function receiptFor(
  plan: VerifiedPlanId,
  method: PaymentMethodId,
  last4?: string
): VerifiedReceipt {
  return {
    id: `rcpt-${Date.now().toString(36)}`,
    paidAt: new Date().toISOString(),
    amount: VERIFIED_PRICES[plan],
    plan,
    method,
    last4,
  };
}

export const useVerifiedStore = create<VerifiedState>((set, get) => ({
  ...defaults(),
  statusReady: false,

  hydrate: async () => {
    await hydrateForCurrentAccount();
  },

  requestVerification: async (request) => {
    // Staff accounts are verified automatically; never overwrite that state.
    if (get().isStaff) return { offline: false };
    const now = new Date().toISOString();
    const next: VerifiedRequest = { ...request, submittedAt: now, updatedAt: now };
    set({
      status: 'pending',
      request: next,
      rejectionReason: '',
      appeal: '',
      isVerified: false,
      verifiedType: 'none',
      verifiedAt: null,
      subscriptionEnd: null,
      subscription: null,
    });
    persist(get());
    syncProfile(false);
    const result = await submitVerificationRequest(next);
    return { offline: !result.ok && result.offline };
  },

  cancelRequest: () => {
    set({
      status: 'none',
      request: null,
      rejectionReason: '',
      appeal: '',
      verifiedType: 'none',
      verifiedAt: null,
      subscriptionEnd: null,
    });
    persist(get());
    void clearIdDocuments();
  },

  subscribe: async (plan, method, last4) => {
    // Staff accounts already hold automatic verification and membership.
    if (get().isStaff) return { offline: false };
    const now = new Date();
    const subscription: VerifiedSubscription = {
      plan,
      method,
      last4,
      startedAt: now.toISOString(),
      renewsAt: nextRenewal(plan, now),
      price: VERIFIED_PRICES[plan],
    };
    set({
      status: 'approved',
      subscription,
      isVerified: true,
      verifiedType: 'meta',
      verifiedAt: now.toISOString(),
      subscriptionEnd: subscription.renewsAt,
      rejectionReason: '',
      appeal: '',
      receipts: [receiptFor(plan, method, last4), ...get().receipts],
    });
    persist(get());
    // Only the Worker can grant a public tick after review approval and payment.
    syncProfile(false);
    const result = await subscribeVerification(plan, method, last4);
    if (result.ok) await get().refreshStatus();
    return { offline: !result.ok && result.offline };
  },

  updatePayment: (method, last4) => {
    const subscription = get().subscription;
    if (!subscription) return;
    set({ subscription: { ...subscription, method, last4 } });
    persist(get());
    void updateVerifiedPayment(method, last4).catch(() => {});
  },

  cancelSubscription: () => {
    if (get().isStaff) return;
    set({
      status: 'none',
      subscription: null,
      isVerified: false,
      verifiedType: 'none',
      verifiedAt: null,
      subscriptionEnd: null,
      request: null,
      appeal: '',
    });
    persist(get());
    syncProfile(false);
    void cancelVerification().catch(() => {});
    void clearIdDocuments();
  },

  fileAppeal: (text) => {
    const body = text.trim();
    if (!body) return;
    const request = get().request;
    const now = new Date().toISOString();
    set({
      status: 'pending',
      appeal: body,
      request: request ? { ...request, updatedAt: now } : request,
    });
    persist(get());
    void submitVerificationAppeal(body).catch(() => {});
  },

  refreshStatus: async () => {
    const result = await fetchVerificationStatus();
    const data = result.ok ? result.data : undefined;
    const next = data?.status;
    if (next === 'pending' || next === 'approved' || next === 'rejected' || next === 'none') {
      const serverVerified = data?.is_verified === true || data?.staff === true;
      const staff = data?.staff === true;
      if (staff) {
        const verifiedAt = typeof data?.verified_at === 'string' ? data.verified_at : new Date().toISOString();
        set({
          status: 'approved',
          isVerified: true,
          isStaff: true,
          verifiedType: 'legacy',
          verifiedAt,
          subscription: null,
          subscriptionEnd: null,
          request: null,
          receipts: [],
          rejectionReason: '',
          appeal: '',
        });
        syncProfile(true);
      } else if (next === 'approved' && serverVerified && !get().subscription) {
        const verifiedAt = typeof data?.verified_at === 'string' ? data.verified_at : new Date().toISOString();
        set({ status: 'approved', isVerified: true, isStaff: false, verifiedType: 'meta', verifiedAt, subscriptionEnd: null });
        syncProfile(true);
      } else {
        const subscription = get().subscription;
        set({
          status: next, isVerified: serverVerified, isStaff: false,
          verifiedType: serverVerified ? 'meta' : 'none',
          verifiedAt: serverVerified ? get().verifiedAt ?? new Date().toISOString() : null,
          ...(next === 'rejected' || next === 'pending' || next === 'none' ? { subscription: next === 'none' ? null : subscription } : {}),
        });
      }
      syncProfile(serverVerified);
      persist(get());
    }
    return get().status;
  },

  reset: () => {
    set({ ...defaults(), statusReady: true });
    syncProfile(false);
    const uid = auth?.currentUser?.uid ?? null;
    if (uid) AsyncStorage.removeItem(STORAGE_KEY_PREFIX + uid).catch(() => {});
    void clearIdDocuments();
  },
}));

if (canPersist) {
  const firebaseAuth = auth;
  if (firebaseAuth) {
    void firebaseAuth
      .authStateReady()
      .then(async () => {
        await loadForAccount(firebaseAuth.currentUser?.uid ?? null);
        initialHydrationComplete = true;
      })
      .catch(() => {
        initialHydrationComplete = true;
      });
    onAuthStateChanged(firebaseAuth, (user) => {
      if (!initialHydrationComplete) return;
      const uid = user?.uid ?? null;
      if (uid === hydratedUid && useVerifiedStore.getState().statusReady) return;
      // A new account starts clean. Its own cache loads next, and the Worker
      // stays the only source that can grant a blue tick.
      useVerifiedStore.setState({ ...defaults(), statusReady: false });
      void loadForAccount(uid);
    });
  } else {
    void loadForAccount(null).then(() => {
      initialHydrationComplete = true;
    });
  }
}

/** Read-only helper for code that is not a component. */
export const verifiedStore = useVerifiedStore;
