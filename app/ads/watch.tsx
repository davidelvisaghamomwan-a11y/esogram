import { Redirect } from 'expo-router';

/** Legacy entry point now redirects to the real, server-verified rewarded-ad flow. */
export default function WatchAdsRedirect() {
  return <Redirect href="/ads/reward?reward=COINS" />;
}
