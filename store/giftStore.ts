/**
 * Gifts and coins (Zustand + AsyncStorage).
 *
 * Coins: credited after checkout, spent when a gift is sent, and paid to a
 * live host at 80%. Sending a gift in a chat writes a DM message with
 * `kind: 'gift'` and `interactionId` = the gift id, so the bubble, the detail
 * screen and the history read one record.
 *
 * Accepting a gift marks it accepted (and sends "Thank you! ❤️" in the chat).
 * A gift that nobody accepts in seven days expires and the coins go back to
 * the sender.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { isApiConfigured } from '@/lib/config';
import {
  GIFT_EXPIRY_MS,
  HOST_SHARE,
  RECEIVER_SHARE,
  itemById,
  type Gift,
  type GiftItem,
} from '@/data/mockGifts';
import {
  fetchGiftHistory,
  fetchGiftWallet,
  sendGiftToWorker,
} from '@/lib/giftApi';

export type GiftSettings = {
  allow: 'everyone' | 'followers' | 'nobody';
  showBadge: boolean;
  notify: boolean;
};

const DEFAULT_SETTINGS: GiftSettings = {
  allow: 'everyone',
  showBadge: true,
  notify: true,
};

const uid = (prefix: string) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

type GiftState = {
  gifts: Gift[];
  balance: number;
  /**
   * Coins added locally by eligible check-in actions. AdMob reward points are
   * held in their own non-transferable server wallet, never in the gift balance.
   */
  pendingCoins: number;
  earned: number;
  spent: number;
  settings: GiftSettings;
  /**
   * Who accepts gifts, by username. The demo seeds one person who does not,
   * so the blocked state is reachable without a second account.
   */
  giftAllowance: Record<string, GiftSettings['allow']>;
  /** Last successful gift send, so the profile can show its short confirmation. */
  sentEvent: { id: number; receiver: string } | null;
  announceGiftSent: (receiver: string) => void;

  /** GET /api/gifts/balance + GET /api/gifts/history */
  syncFromServer: () => Promise<void>;
  /** Adds coins earned on this device and keeps them across a wallet sync. */
  creditCoins: (coins: number) => void;
  /** The Worker now holds these coins, so they stop counting as pending. */
  settlePending: (coins: number) => void;
  /** POST /threads/:id/gift or /live/:id/gift or /post/:id/gift */
  sendGift: (input: {
    item: GiftItem;
    senderId: string;
    receiverId: string;
    message: string;
    threadId?: string;
    liveId?: string;
    postId?: string;
    /** A post gift says which kind of post; no postId means the person. */
    postType?: 'video' | 'photo' | 'profile' | 'live';
    /** Post thumbnail, kept so Earnings shows which post earned the gift. */
    postThumbnail?: string;
  }) => Gift | null;
  /** POST /gift/:id/accept */
  acceptGift: (giftId: string) => void;
  /** Sends the thank-you message without changing the status. */
  thankGift: (giftId: string) => void;
  /** POST /gift/:id/claim — a live or post gift lands in your collection. */
  claimGift: (giftId: string) => void;
  /** Expire old gifts and refund the sender. */
  expireGifts: () => void;
  setSetting: <K extends keyof GiftSettings>(key: K, value: GiftSettings[K]) => void;
  reset: () => void;
};

export const useGiftStore = create<GiftState>((set, get) => ({
  // Gifts and coins start at zero: only a real send or purchase changes them.
  gifts: [] as Gift[],
  balance: 0,
  pendingCoins: 0,
  earned: 0,
  spent: 0,
  settings: DEFAULT_SETTINGS,
  giftAllowance: {} as GiftState['giftAllowance'],
  sentEvent: null,
  announceGiftSent: (receiver) => set({ sentEvent: { id: Date.now(), receiver } }),

  // The Worker owns the wallet and the Live gifts. A device row that the
  // Worker does not return stays, so an unsent gift never disappears.
  syncFromServer: async () => {
    const [wallet, history] = await Promise.all([fetchGiftWallet(), fetchGiftHistory()]);
    if (!wallet && !history) return;
    set((state) => {
      const remote: Gift[] = (history ?? []).map((row) => ({
        id: row.id,
        itemId: row.item_id,
        name: row.name,
        emoji: row.emoji,
        priceCoins: row.coins,
        senderId: row.sender_username ?? '',
        senderUsername: row.sender_username ?? '',
        receiverId: row.receiver_username ?? '',
        threadId: row.thread_id ?? undefined,
        liveId: row.live_id ?? undefined,
        postId: row.post_id ?? undefined,
        postType: row.post_type ?? undefined,
        creatorUsdCents: row.creator_usd_cents ?? undefined,
        message: '',
        createdAt: row.created_at,
        status: 'accepted',
        isPremium: false,
      }));
      const known = new Set(remote.map((gift) => gift.id));
      return {
        gifts: history
          ? [...remote, ...state.gifts.filter((gift) => !known.has(gift.id))]
          : state.gifts,
        // The server balance plus the coins earned on this device: a sync
        // cannot wipe a watched ad or a daily check-in.
        balance: wallet ? wallet.balance + state.pendingCoins : state.balance,
        earned: wallet ? wallet.earned : state.earned,
        spent: wallet ? wallet.spent : state.spent,
      };
    });
  },

  sendGift: ({
    item,
    senderId,
    receiverId,
    message,
    threadId,
    liveId,
    postId,
    postType,
    postThumbnail,
  }) => {
    // A gift always goes to someone else. Your own post, live or chat has no
    // receiver, so the send stops here.
    if (!receiverId || senderId === receiverId) return null;
    if (get().balance < item.priceCoins) return null;
    const gift: Gift = {
      id: uid('gift'),
      itemId: item.id,
      name: item.name,
      emoji: item.emoji,
      priceCoins: item.priceCoins,
      senderId,
      senderUsername: senderId,
      receiverId,
      threadId,
      liveId,
      postId,
      postType: postType ?? (postId ? 'photo' : undefined),
      postThumbnail,
      message: message.trim(),
      createdAt: new Date().toISOString(),
      status: liveId || postId ? 'accepted' : 'sent',
      isPremium: item.isPremium,
    };
    const hostCoins = liveId ? Math.floor(item.priceCoins * HOST_SHARE) : 0;
    set((state) => ({
      gifts: [gift, ...state.gifts],
      balance: state.balance - item.priceCoins,
      spent: state.spent + item.priceCoins,
      // A live host earns their share at once.
      earned: state.earned + hostCoins,
    }));

    // The Worker holds the coins and the row. Its balance replaces the count
    // here; a refused gift leaves the list and the device numbers go back.
    if (!isApiConfigured) return gift;
    void sendGiftToWorker({
      giftId: item.id,
      threadId,
      liveId,
      postId,
      message: message.trim() || undefined,
    }).then((result) => {
      if (result) {
        set((state) => ({ balance: result.balance + state.pendingCoins }));
        return;
      }
      set((state) => ({
        gifts: state.gifts.filter((row) => row.id !== gift.id),
        balance: state.balance + item.priceCoins,
        spent: Math.max(0, state.spent - item.priceCoins),
        earned: Math.max(0, state.earned - hostCoins),
      }));
      void get().syncFromServer();
    });

    return gift;
  },

  // The receiver earns 70% of the coins; the other 30% is the app fee.
  acceptGift: (giftId) =>
    set((state) => {
      const price = state.gifts.find((gift) => gift.id === giftId)?.priceCoins ?? 0;
      return {
        gifts: state.gifts.map((gift) =>
          gift.id === giftId ? { ...gift, status: 'accepted' } : gift
        ),
        earned: state.earned + Math.floor(price * RECEIVER_SHARE),
      };
    }),

  thankGift: (giftId) =>
    set((state) => ({
      gifts: state.gifts.map((gift) =>
        gift.id === giftId ? { ...gift, thanked: true } as Gift : gift
      ),
    })),

  claimGift: (giftId) =>
    set((state) => ({
      gifts: state.gifts.map((gift) =>
        gift.id === giftId ? { ...gift, status: 'claimed' } : gift
      ),
    })),

  expireGifts: () =>
    set((state) => {
      let refund = 0;
      const gifts = state.gifts.map((gift) => {
        if (gift.status !== 'sent') return gift;
        if (Date.now() - new Date(gift.createdAt).getTime() < GIFT_EXPIRY_MS) return gift;
        if (gift.senderId === 'alex_travels') refund += gift.priceCoins;
        return { ...gift, status: 'expired' as const };
      });
      return { gifts, balance: state.balance + refund };
    }),

  creditCoins: (coins) =>
    set((state) => ({
      balance: state.balance + Math.max(0, coins),
      pendingCoins: state.pendingCoins + Math.max(0, coins),
    })),

  settlePending: (coins) =>
    set((state) => ({ pendingCoins: Math.max(0, state.pendingCoins - Math.max(0, coins)) })),

  setSetting: (key, value) => set((state) => ({ settings: { ...state.settings, [key]: value } })),

  reset: () =>
    set({
      gifts: [],
      balance: 0,
      pendingCoins: 0,
      earned: 0,
      spent: 0,
      settings: DEFAULT_SETTINGS,
      giftAllowance: {},
    }),
}));

/* AsyncStorage persistence                                                   */

type Persisted = Pick<
  GiftState,
  'gifts' | 'balance' | 'pendingCoins' | 'earned' | 'spent' | 'settings'
>;

function persistedFields(state: GiftState): Persisted {
  return {
    gifts: state.gifts,
    balance: state.balance,
    pendingCoins: state.pendingCoins,
    earned: state.earned,
    spent: state.spent,
    settings: state.settings,
  };
}

export async function hydrateGiftStore(): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem('esogram.gifts.v1');
    if (raw) {
      const saved = JSON.parse(raw) as Partial<Persisted>;
      useGiftStore.setState({
        gifts: saved.gifts ?? [],
        balance: saved.balance ?? 0,
        pendingCoins: saved.pendingCoins ?? 0,
        earned: saved.earned ?? 0,
        spent: saved.spent ?? 0,
        settings: { ...DEFAULT_SETTINGS, ...(saved.settings ?? {}) },
      });
    }
  } catch {
    // A bad record starts fresh.
  }
  // Then the Worker numbers replace the saved ones.
  await useGiftStore.getState().syncFromServer();
}

useGiftStore.subscribe((state) => {
  AsyncStorage.setItem('esogram.gifts.v1', JSON.stringify(persistedFields(state))).catch(() => {});
});

void hydrateGiftStore();

/** The gift shop item a stored gift came from. */
export function giftItemOf(gift: Gift): GiftItem {
  return { ...itemById(gift.itemId), name: gift.name, emoji: gift.emoji, priceCoins: gift.priceCoins };
}
