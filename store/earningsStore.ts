/**
 * Creator earnings and payouts (Zustand + AsyncStorage).
 *
 * The balance itself lives in `giftStore.earned` (coins); this store holds the
 * two things a payout needs: the payout method and the withdrawals. A
 * withdrawal takes dollars off the balance and waits as "pending", which is
 * what the Worker does when a payout is queued.
 *
 * Nothing is sent to a bank in this build: the request is recorded, the amount
 * leaves the balance, and the status stays "pending" until a payout provider
 * confirms it.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

const STORAGE_KEY = 'esogram.earnings.v1';

/** The smallest payout the shop accepts, in dollars. */
export const MIN_WITHDRAWAL = 10;

/**
 * Where a payout goes. A bank keeps only the last four digits: the full account
 * number goes to the payout provider and is never written to the device.
 */
export type PayoutMethod = {
  kind: 'bank' | 'paypal';
  /** "Bank account" or "PayPal". */
  label: string;
  /** Bank only. */
  last4?: string;
  /** Bank only: the country the account is in. */
  country?: string;
  /** PayPal only. */
  paypalEmail?: string;
};

export type Withdrawal = {
  id: string;
  amountUSD: number;
  method: string;
  status: 'pending' | 'completed' | 'failed';
  createdAt: string;
};

type EarningsState = {
  payoutMethod: PayoutMethod | null;
  withdrawals: Withdrawal[];
  hydrate: () => Promise<void>;
  setPayoutMethod: (method: PayoutMethod | null) => void;
  /** Records a pending payout. Returns the row, or null when it is refused. */
  requestWithdrawal: (amountUSD: number, balanceUSD: number) => Withdrawal | null;
  reset: () => void;
};

function persist(state: Pick<EarningsState, 'payoutMethod' | 'withdrawals'>) {
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state)).catch(() => {});
}

export const useEarningsStore = create<EarningsState>((set, get) => ({
  payoutMethod: { kind: 'bank', label: 'Bank account', last4: '4242', country: 'United States' },
  withdrawals: [],

  hydrate: async () => {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as {
        payoutMethod?: PayoutMethod | null;
        withdrawals?: Withdrawal[];
      };
      set({
        payoutMethod: saved.payoutMethod ?? get().payoutMethod,
        withdrawals: Array.isArray(saved.withdrawals) ? saved.withdrawals : [],
      });
    } catch {
      // A broken record keeps the defaults.
    }
  },

  setPayoutMethod: (method) => {
    set({ payoutMethod: method });
    persist(get());
  },

  requestWithdrawal: (amountUSD, balanceUSD) => {
    const amount = Math.round(amountUSD * 100) / 100;
    if (!Number.isFinite(amount) || amount < MIN_WITHDRAWAL) return null;
    if (amount > balanceUSD) return null;
    const method = get().payoutMethod;
    const row: Withdrawal = {
      id: `wd-${Date.now()}`,
      amountUSD: amount,
      method: method
        ? method.kind === 'paypal'
          ? `PayPal ${method.paypalEmail ?? ''}`.trim()
          : `${method.label} ending in ${method.last4 ?? '----'}`
        : 'Payout account',
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    set({ withdrawals: [row, ...get().withdrawals] });
    persist(get());
    return row;
  },

  reset: () => {
    set({
      payoutMethod: { kind: 'bank', label: 'Bank account', last4: '4242', country: 'United States' },
      withdrawals: [],
    });
    AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
  },
}));

void useEarningsStore.getState().hydrate();
