/**
 * Subscriptions + gifts (Zustand + AsyncStorage).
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
import { fetchSubscriptions, subscribeCreator, unsubscribeCreator } from '@/lib/subscriptionApi';
import { GIFTS, type Gift, type GiftReceipt, type SubscriptionPlan } from '@/lib/mockAll';
import { useProfileStore } from '@/store/profileStore';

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
}

export const useSubscriptionStore = create<SubscriptionState>((set, get) => ({
  subscriptions: {},
  coins: 100,
  earnings: 120,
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
    let local: Record<string, Subscription> = {};
    try {
      const raw = await AsyncStorage.getItem(storageKey());
      if (raw) {
        const saved = JSON.parse(raw) as Partial<{ subscriptions: Record<string, Subscription> }>;
        local = saved.subscriptions ?? {};
      }
    } catch {
      // The D1 subscription list is fetched below.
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

  buyCoins: (amount) => {
    set((state) => ({ coins: state.coins + amount }));
    persist(get());
    // POST /gifts/buy-coins
  },

  sendGift: ({ giftId, to, context }) => {
    const gift = GIFTS.find((item) => item.id === giftId);
    if (!gift || get().coins < gift.coins) return null;
    const receipt: GiftReceipt = {
      id: `gift-${Date.now()}`,
      giftId: gift.id,
      from: useProfileStore.getState().me,
      to,
      at: new Date().toISOString(),
      context,
    };
    set((state) => ({
      coins: state.coins - gift.coins,
      earnings: state.earnings + gift.usd,
      history: [receipt, ...state.history],
    }));
    persist(get());
    // POST /live/:id/gift or POST /reels/:id/gift
    return gift;
  },

  withdraw: (method) => {
    if (get().earnings <= 0) return false;
    set({ earnings: 0 });
    persist(get());
    // POST /gifts/withdraw { method }
    return true;
  },
}));

 
if (auth) {
  onAuthStateChanged(auth, (user) => {
    useSubscriptionStore.setState({ subscriptions: {}, coins: 0, earnings: 0, history: [], status: 'idle' });
    if (user) void useSubscriptionStore.getState().hydrate();
  });
}
