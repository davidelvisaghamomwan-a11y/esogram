const FIREBASE_AUTH_ORIGIN = 'https://esogram-fa6c6.firebaseapp.com';
const APP_ORIGIN = 'https://esogram.com';

/** Reads mode from the action query, including a Firebase wrapper URL. */
function findActionMode(params, depth = 0) {
  const mode = params.get('mode');
  if (mode) return mode;
  if (depth >= 3) return '';
  for (const key of ['link', 'deep_link_id', 'continueUrl']) {
    const nested = params.get(key);
    if (!nested) continue;
    try {
      const parsed = new URL(nested);
      const nestedMode = findActionMode(parsed.searchParams, depth + 1);
      if (nestedMode) return nestedMode;
    } catch {
      // Ignore malformed wrapper values.
    }
  }
  return '';
}

export default {
  async fetch(request) {
    const incoming = new URL(request.url);
    if (!incoming.pathname.startsWith('/__/auth/')) {
      return new Response('Not found', { status: 404 });
    }

    // Keep Firebase action links on Esogram pages instead of the Firebase host.
    if (incoming.pathname === '/__/auth/action') {
      const mode = findActionMode(incoming.searchParams);
      const target = mode === 'resetPassword'
        ? '/reset-password'
        : mode === 'verifyEmail'
          ? '/email-verified'
          : !mode && incoming.searchParams.has('oobCode')
            ? '/reset-password'
            : '';
      if (target) {
        return Response.redirect(new URL(target + incoming.search, APP_ORIGIN).toString(), 302);
      }
    }

    // Keep the browser on esogram.com while transparently forwarding Firebase's
    // reserved auth helper endpoints. This is Google's documented reverse-proxy
    // approach for apps hosted outside Firebase Hosting.
    const upstream = new URL(incoming.pathname + incoming.search, FIREBASE_AUTH_ORIGIN);
    const upstreamRequest = new Request(upstream, request);
    return fetch(upstreamRequest);
  },
};
