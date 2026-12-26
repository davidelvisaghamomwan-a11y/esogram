import { Redirect } from 'expo-router';

/**
 * Canonical public entry point for Esogram Premium.
 * Keeps https://esogram.com/premium stable while the subscription screen
 * remains the single source of truth for billing and membership status.
 */
export default function PremiumDeepLink() {
  return <Redirect href="/settings/subscription" />;
}
