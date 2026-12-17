/** Firebase's persisted state is only used to choose the startup presentation. */
export type StartupSession = 'pending' | 'signed-in' | 'signed-out' | 'unknown';

type StartupAuth = { authStateReady: () => Promise<void>; currentUser: unknown };

/** Wait briefly for Firebase without trusting a cached account as authorization. */
export function observeStartupSession(
  auth: StartupAuth | null,
  onResolved: (session: StartupSession) => void,
  timeoutMs = 1000
): () => void {
  let finished = false;
  const finish = (session: StartupSession) => {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    onResolved(session);
  };
  const timer = setTimeout(() => finish('unknown'), timeoutMs);
  if (!auth) finish('signed-out');
  else {
    Promise.resolve().then(() => auth.authStateReady()).then(
      () => finish(auth.currentUser ? 'signed-in' : 'signed-out'),
      () => finish('unknown')
    );
  }
  return () => { finished = true; clearTimeout(timer); };
}

export function startupSplashPolicy(platform: string, session: StartupSession, fontsReady: boolean) {
  const waitingForSession = platform !== 'web' && session === 'pending';
  const skipBrandedSplash = platform === 'web' || session === 'signed-in' || session === 'unknown';
  return { waitingForSession, skipBrandedSplash, ready: !waitingForSession && (skipBrandedSplash || fontsReady) };
}
