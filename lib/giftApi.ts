/**
 * Gifts and coins. The Worker keeps the coin wallet and the Live gifts.
 *
 *   GET /api/gifts/balance   { balance, earned, spent }
 *   GET /api/gifts/history   { gifts: [...] }
 *
 * A failed call returns null, so the device numbers stay on screen.
 */
import { apiRequest } from '@/lib/api';

export type GiftWalletRow = {
  balance: number;
  earned: number;
  spent: number;
};

export type GiftHistoryRow = {
  id: string;
  live_id: string;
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
