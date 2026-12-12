/**
 * Meta Verified API calls.
 *
 * Endpoints from the brief:
 *   POST /verified/request
 *   GET  /verified/status
 *   POST /verified/subscribe
 *   POST /verified/cancel
 *
 * The app also needs to change a payment method and to appeal a rejection, so
 * two more calls sit below. Every call still tolerates a 404/405, so a Worker
 * without these routes keeps the change on the device.
 */
import { ApiError, apiRequest } from '@/lib/api';
import type {
  PaymentMethodId,
  VerifiedPlanId,
  VerifiedRequest,
} from '@/data/mockVerified';

export type VerifiedResult =
  | { ok: true; data?: Record<string, unknown> }
  | { ok: false; offline: boolean; message: string };

async function send(path: string, init?: RequestInit): Promise<VerifiedResult> {
  try {
    const data = await apiRequest<Record<string, unknown>>(path, init);
    return { ok: true, data: data && typeof data === 'object' ? data : undefined };
  } catch (error) {
    if (error instanceof ApiError) {
      const offline = error.status === 404 || error.status === 405;
      return { ok: false, offline, message: error.message };
    }
    return { ok: false, offline: true, message: 'No connection' };
  }
}

/** POST /verified/request — the ID photos stay on the device. */
export function submitVerificationRequest(
  request: VerifiedRequest
): Promise<VerifiedResult> {
  return send('/api/verified/request', {
    method: 'POST',
    body: JSON.stringify({
      full_name: request.fullName,
      known_as: request.knownAs,
      category: request.category,
      audience: request.audience,
      links: request.links,
    }),
  });
}

/** GET /verified/status — pending, approved or rejected. */
export function fetchVerificationStatus(): Promise<VerifiedResult> {
  return send('/api/verified/status');
}

/** POST /verified/subscribe */
export function subscribeVerification(
  plan: VerifiedPlanId,
  method: PaymentMethodId,
  last4?: string
): Promise<VerifiedResult> {
  return send('/api/verified/subscribe', {
    method: 'POST',
    body: JSON.stringify({ plan, payment_method: method, last4 }),
  });
}

/** POST /verified/cancel */
export function cancelVerification(): Promise<VerifiedResult> {
  return send('/api/verified/cancel', { method: 'POST' });
}

/** POST /verified/payment — Update payment, no new charge. */
export function updateVerifiedPayment(
  method: PaymentMethodId,
  last4?: string
): Promise<VerifiedResult> {
  return send('/api/verified/payment', {
    method: 'POST',
    body: JSON.stringify({ payment_method: method, last4 }),
  });
}

/** POST /verified/appeal — one text, sent after a rejection. */
export function submitVerificationAppeal(text: string): Promise<VerifiedResult> {
  return send('/api/verified/appeal', {
    method: 'POST',
    body: JSON.stringify({ text }),
  });
}
