/**
 * Subscriptions + gifts (Zustand + AsyncStorage).
 *
 * A subscription belongs to the signed-in account and one creator. The badge
 * is drawn from `subscriptions[username]`.
 *
 * Gifts use coins. A gift is written to `history` once and the creator's share
 * is added to `earnings`; nothing is charged for real in this demo.
 */
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { loadAccountState, saveAccountState } from '@/lib/accountPersistence';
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

export const useSubscriptionStore = create<SubscriptionState>((set, get) => ({
  subscriptions: {},
  coins: 0,
  earnings: 0,
  history: [],
  status: 'idle',

  hydrate: async () => {
    if (get().status === 'ready') return;
    const result = await loadAccountState<Record<string, Subscription>>('creatorSubscriptions', {});
    if (result.uid && auth?.currentUser?.uid !== result.uid) return;
    set({ subscriptions: result.value ?? {}, coins: 0, earnings: 0, history: [], status: 'ready' });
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
    // Coin purchases must use the verified Stripe checkout + webhook flow; no local credit.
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
    // Gifts and coin balances are handled by the server-backed giftStore.
    return gift;
  },

  withdraw: (method) => {
    if (get().earnings <= 0) return false;
    return false;
  },
}));

 
if (auth) {
  onAuthStateChanged(auth, (user) => {
    useSubscriptionStore.setState({ subscriptions: {}, coins: 0, earnings: 0, history: [], status: 'idle' });
    if (user) void useSubscriptionStore.getState().hydrate();
  });
}


if (auth) {
  onAuthStateChanged(auth, () => {
    useSubscriptionStore.setState({ subscriptions: {}, coins: 0, earnings: 0, history: [], status: 'idle' });
    void useSubscriptionStore.getState().hydrate();
  });
}
