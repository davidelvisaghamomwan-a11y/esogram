/**
 * Creator subscriptions and the account centre.
 *
 *   GET    /api/subscriptions              creators I subscribe to
 *   POST   /api/subscriptions/:username    subscribe
 *   DELETE /api/subscriptions/:username    stop
 *   GET    /api/account/center             the accounts and devices on my login
 *
 * Both groups tolerate a missing route: the settings screens read the device
 * copy when the call returns null.
 */
import { ApiError, apiRequest } from '@/lib/api';

export type CreatorSubscription = {
  id: string;
  username: string;
  name: string;
  avatarUrl: string;
  isVerified: boolean;
  since: string;
};

export type AccountDevice = {
  id: string;
  device_name: string;
  platform: string;
  created_at: string;
  last_active_at: string;
};

export type AccountCenter = {
  accounts: {
    id: string;
    username: string;
    email: string | null;
    isVerified: boolean;
    createdAt: string;
  }[];
  current_id: string;
  sessions: number;
  devices: AccountDevice[];
  subscriptions: number;
  status: string;
};

async function quiet<T>(run: () => Promise<T>): Promise<T | null> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof ApiError) return null;
    return null;
  }
}

export function fetchSubscriptions() {
  return quiet(() => apiRequest<{ creators: CreatorSubscription[] }>('/api/subscriptions'));
}

export function subscribeCreator(username: string) {
  return quiet(() =>
    apiRequest<{ subscribed: boolean }>(`/api/subscriptions/${encodeURIComponent(username)}`, {
      method: 'POST',
    })
  );
}

export function unsubscribeCreator(username: string) {
  return quiet(() =>
    apiRequest<{ subscribed: boolean }>(`/api/subscriptions/${encodeURIComponent(username)}`, {
      method: 'DELETE',
    })
  );
}

export function fetchAccountCenter() {
  return quiet(() => apiRequest<AccountCenter>('/api/account/center'));
}
