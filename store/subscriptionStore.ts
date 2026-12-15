/**
 * Creator subscriptions (D1-backed) and server-owned wallet actions.
 *
 * A subscription belongs to the signed-in account and one creator. The badge
 * is drawn from `subscriptions[username]`.
 *
 * Gifts use coins. A gift is written to `history` once and the creator's share
 * is added to `earnings`; nothing is charged for real in this demo.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { loadAccountState, saveAccountState } from '@/lib/accountPersistence';
import { fetchSubscriptions, subscribeCreator, unsubscribeCreator } from '@/lib/subscriptionApi';
import { type Gift, type GiftReceipt, type SubscriptionPlan } from '@/lib/mockAll';

const storageKey = () => `esogram.subscriptions.v2:${auth?.currentUser?.uid ?? 'anonymous'}`;

export type Subscription = {
  username: string;
  plan: SubscriptionPlan;
  price: string;
  since: string;
};

type SubscriptionState = {
  subscriptions: Record<string, Subscription>;
  coins: number;
  earnings: number;
  history: GiftReceipt[];
  status: 'idle' | 'ready';
  isSubscribed: (username: string) => boolean;
  subscribe: (username: string, plan: SubscriptionPlan, price: string) => void;
  cancel: (username: string) => void;
  buyCoins: (amount: number) => void;
  sendGift: (input: { giftId: string; to: string; context: 'live' | 'reel' }) => Gift | null;
  withdraw: (method: 'bank' | 'paypal') => boolean;
  hydrate: () => Promise<void>;
};

function persist(state: SubscriptionState) {
  if (!auth?.currentUser?.uid) return;
  AsyncStorage.setItem(storageKey(), JSON.stringify({ subscriptions: state.subscriptions })).catch(() => {});
  void saveAccountState('creatorSubscriptionDetails', state.subscriptions);
}

export const useSubscriptionStore = create<SubscriptionState>((set, get) => ({
  subscriptions: {},
  coins: 0,
  earnings: 0,
  history: [],
  status: 'idle',

  hydrate: async () => {
    if (get().status === 'ready') return;
    await auth?.authStateReady().catch(() => {});
    const uid = auth?.currentUser?.uid ?? null;
    if (!uid) {
      set({ subscriptions: {}, coins: 0, earnings: 0, history: [], status: 'ready' });
      return;
    }
    const details = await loadAccountState<Record<string, Subscription>>('creatorSubscriptionDetails', {});
    if (auth?.currentUser?.uid !== uid) return;
    let local = details.value ?? {};
    try {
      const raw = await AsyncStorage.getItem(storageKey());
      if (raw) {
        const saved = JSON.parse(raw) as Partial<{ subscriptions: Record<string, Subscription> }>;
        local = { ...local, ...(saved.subscriptions ?? {}) };
      }
    } catch {
      // D1 metadata remains available through the shared account state.
    }
    const remote = await fetchSubscriptions();
    if (auth?.currentUser?.uid !== uid) return;
    if (remote?.creators) {
      const subscriptions = Object.fromEntries(remote.creators.map((creator) => {
        const cached = local[creator.username];
        return [creator.username, {
          username: creator.username,
          plan: cached?.plan ?? 'monthly',
          price: cached?.price ?? 'Active',
          since: creator.since,
        } satisfies Subscription];
      }));
      set({ subscriptions, coins: 0, earnings: 0, history: [], status: 'ready' });
      persist(get());
    } else {
      set({ subscriptions: local, coins: 0, earnings: 0, history: [], status: 'ready' });
    }
  },

  isSubscribed: (username) => Boolean(get().subscriptions[username]),

  subscribe: (username, plan, price) => {
    set((state) => ({
      subscriptions: {
        ...state.subscriptions,
        [username]: { username, plan, price, since: new Date().toISOString() },
      },
    }));
    persist(get());
    void subscribeCreator(username).catch(() => {});
    // POST /subscriptions/:username
  },

  cancel: (username) => {
    set((state) => {
      const next = { ...state.subscriptions };
      delete next[username];
      return { subscriptions: next };
    });
    persist(get());
    void unsubscribeCreator(username).catch(() => {});
    // POST /subscriptions/:username/cancel
  },

  buyCoins: (_amount) => {
    // Purchases are credited only by the verified Stripe webhook.
  },

  sendGift: (_input) => {
    // The server-backed giftStore owns wallet debits and gift history.
    return null;
  },

  withdraw: (_method) => false,
}));

 
if (auth) {
  onAuthStateChanged(auth, (user) => {
    useSubscriptionStore.setState({ subscriptions: {}, coins: 0, earnings: 0, history: [], status: 'idle' });
    if (user) void useSubscriptionStore.getState().hydrate();
  });
}
