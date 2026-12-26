import { apiRequest } from '@/lib/api';
export type BillingSubscription = {
  plan: string; status: string; current_period_start: string | null; current_period_end: string | null;
  cancel_at_period_end: number; canceled_at: string | null; trial_end: string | null;
  risk_status: string; updated_at: string; has_billing_customer: boolean; staff?: boolean;
};
export const fetchBillingSubscription = () => apiRequest<{subscription:BillingSubscription|null}>('/api/billing/subscription');
export const startPremiumCheckout = (plan:'monthly'|'yearly') => apiRequest<{checkout_url:string;session_id:string;plan:string}>('/api/billing/subscription-checkout',{method:'POST',body:JSON.stringify({plan})});
export const openBillingPortal = () => apiRequest<{portal_url:string}>('/api/billing/portal',{method:'POST',body:'{}'});
