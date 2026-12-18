const FIREBASE_AUTH_ORIGIN = 'https://esogram-fa6c6.firebaseapp.com';

export default {
  async fetch(request) {
    const incoming = new URL(request.url);
    if (!incoming.pathname.startsWith('/__/auth/')) {
      return new Response('Not found', { status: 404 });
    }

    // Keep the browser on esogram.com while transparently forwarding Firebase's
    // reserved auth helper endpoints. This is Google's documented reverse-proxy
    // approach for apps hosted outside Firebase Hosting.
    const upstream = new URL(incoming.pathname + incoming.search, FIREBASE_AUTH_ORIGIN);
    const upstreamRequest = new Request(upstream, request);
    return fetch(upstreamRequest);
  },
};
