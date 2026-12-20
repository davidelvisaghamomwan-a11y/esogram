/**
 * Gifts and coins. The Worker keeps the coin wallet and the gift rows.
 *
 *   GET  /api/gifts/balance   { balance, earned, spent }
 *   GET  /api/gifts/history   { gifts: [...] }
 *   POST /api/gifts/send      body { gift_id, thread_id?, live_id?, post_id? }
 *
 * A failed call returns null, so the device numbers stay on screen.
 */
import { apiRequest } from '@/lib/api';
import { isApiConfigured } from '@/lib/config';

export type GiftWalletRow = {
  balance: number;
  earned: number;
  spent: number;
};

export type GiftHistoryRow = {
  id: string;
  live_id: string | null;
  thread_id?: string | null;
  post_id?: string | null;
  post_type?: 'video' | 'photo' | null;
  creator_usd_cents?: number | null;
  item_id: string;
  name: string;
  emoji: string;
  coins: number;
  sender_username: string | null;
  receiver_username: string | null;
  created_at: string;
  direction: 'sent' | 'received';
};

export async function fetchGiftWallet(): Promise<GiftWalletRow | null> {
  try {
    const data = await apiRequest<GiftWalletRow>('/api/gifts/balance');
    if (!data) return null;
    return {
      balance: Number(data.balance ?? 0),
      earned: Number(data.earned ?? 0),
      spent: Number(data.spent ?? 0),
    };
  } catch {
    return null;
  }
}

export async function fetchGiftHistory(): Promise<GiftHistoryRow[] | null> {
  try {
    const data = await apiRequest<{ gifts?: GiftHistoryRow[] }>('/api/gifts/history');
    return Array.isArray(data?.gifts) ? data.gifts : null;
  } catch {
    return null;
  }
}

/** Start the web checkout. Only the verified server webhook credits coins. */
export async function createCoinCheckout(coins: number): Promise<string | null> {
  const packageId = ({ 100: 'starter', 550: 'creator', 1200: 'premium' } as Record<number, string>)[coins];
  if (!packageId) return null;
  try {
    const data = await apiRequest<{ checkout_url?: string }>('/api/billing/coin-checkout', {
      method: 'POST',
      body: JSON.stringify({ package_id: packageId }),
    });
    if (!data.checkout_url) return null;
    const url = new URL(data.checkout_url);
    if (url.protocol !== 'https:' || url.hostname !== 'checkout.stripe.com' || url.port || url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export type GiftSendInput = {
  giftId: string;
  threadId?: string;
  liveId?: string;
  postId?: string;
  message?: string;
};

/**
 * Sends one gift. The Worker sets the price and takes the coins, so the answer
 * is the only proof that the gift exists. Null means it was not sent.
 */
export async function sendGiftToWorker(
  input: GiftSendInput
): Promise<{ balance: number } | null> {
  if (!isApiConfigured) return null;
  try {
    const data = await apiRequest<{ balance?: number }>('/api/gifts/send', {
      method: 'POST',
      body: JSON.stringify({
        gift_id: input.giftId,
        thread_id: input.threadId,
        live_id: input.liveId,
        post_id: input.postId,
        message: input.message,
      }),
    });
    return { balance: Number(data?.balance ?? 0) };
  } catch {
    return null;
  }
}
