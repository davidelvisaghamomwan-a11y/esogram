import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import ts from 'typescript';
import worker from '../worker/src/index.js';

const read = (path) => fs.readFileSync(path, 'utf8');

function loadTs(path, virtual = {}) {
  const source = read(path);
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  }).outputText;
  const module = { exports: {} };
  const localRequire = (name) => {
    if (name in virtual) return virtual[name];
    throw new Error(`Missing mock module ${name} while loading ${path}`);
  };
  new Function('require', 'module', 'exports', js)(localRequire, module, module.exports);
  return module.exports;
}

function makeStore() {
  let state;
  const create = (initializer) => {
    if (typeof initializer !== 'function') return (next) => create(next);
    const set = (partial) => {
      const next = typeof partial === 'function' ? partial(state) : partial;
      state = { ...state, ...next };
    };
    const get = () => state;
    const hook = (selector) => (selector ? selector(state) : state);
    hook.getState = get;
    hook.setState = set;
    state = initializer(set, get);
    return hook;
  };
  return create;
}

test('Worker message flow: request waits for the recipient, a reply accepts it, and CORS allows idempotency-key', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const env = {
    FIREBASE_PROJECT_ID: 'fixture',
    DB: {
      prepare(sql) {
        let args = [];
        return {
          sql,
          bind(...values) { args = values; return this; },
          async first() { return db.prepare(sql).get(...args); },
          async all() { return { results: db.prepare(sql).all(...args) }; },
          async run() { return { meta: db.prepare(sql).run(...args) }; },
        };
      },
      batch(items) {
        return Promise.all(items.map((item) => (item.sql.startsWith('PRAGMA') ? item.all() : item.run())));
      },
    },
    FILES: { async put() {}, async get() { return null; }, async delete() {} },
  };
  const origin = 'https://api.example.test';
  const call = (url, init) => worker.fetch(new Request(url, init), env, { waitUntil() {} });
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (String(url).startsWith('https://www.googleapis.com/')) {
      return Response.json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'local' }] });
    }
    throw new Error('Unexpected fetch ' + url);
  });

  assert.equal((await call(origin + '/api/health')).status, 200);
  const preflight = await call(origin + '/api/ads/ad_test/impression', {
    method: 'OPTIONS',
    headers: {
      origin: 'https://esogram.app',
      'access-control-request-method': 'POST',
      'access-control-request-headers': 'content-type,authorization,idempotency-key',
    },
  });
  assert.equal(preflight.status, 204);
  assert.match(preflight.headers.get('access-control-allow-headers') ?? '', /idempotency-key/i, 'the ad impression preflight allows idempotency-key');
  const now = Math.floor(Date.now() / 1000);
  const tokenFor = (sub, email) => {
    const claims = {
      sub, aud: 'fixture', iss: 'https://securetoken.google.com/fixture',
      iat: now, exp: now + 300, email, email_verified: true,
    };
    const data = [{ alg: 'RS256', kid: 'local' }, claims]
      .map((part) => Buffer.from(JSON.stringify(part)).toString('base64url')).join('.');
    return data + '.' + sign('RSA-SHA256', Buffer.from(data), privateKey).toString('base64url');
  };
  const senderToken = tokenFor('uid-sender', 'sender@example.test');
  const recipientToken = tokenFor('uid-recipient', 'recipient@example.test');
  const authFetch = (token, path, method = 'GET', body) => call(origin + path, {
    method,
    headers: { authorization: 'Bearer ' + token, ...(body ? { 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

  const register = async (token, username) => {
    const response = await authFetch(token, '/api/auth/register', 'POST', {
      username, display_name: username.replace('_', ' '), birthday: '2000-01-01', gender: 'Prefer not to say',
    });
    assert.equal(response.status, 201);
    return (await response.json()).user;
  };
  await register(senderToken, 'dm_sender');
  const recipient = await register(recipientToken, 'dm_recipient');
  const sender = await authFetch(senderToken, '/api/me').then((r) => r.json()).then((r) => r.user);

  const created = await authFetch(senderToken, '/api/threads', 'POST', { user_id: recipient.id });
  assert.equal(created.status, 201);
  const { id: threadId } = await created.json();

  const incoming = await authFetch(recipientToken, '/api/message-requests').then((r) => r.json());
  const request = incoming.requests.find((item) => item.threadId === threadId);
  assert.ok(request, 'recipient sees the pending request');
  assert.equal(request.status, 'pending');
  assert.equal(request.from.username, 'dm_sender');

  const first = await authFetch(senderToken, `/api/threads/${threadId}/messages`, 'POST', {
    body: 'Hello', client_message_id: 'client-msg-0001',
  });
  assert.equal(first.status, 201);
  const firstRow = await first.json();
  const duplicate = await authFetch(senderToken, `/api/threads/${threadId}/messages`, 'POST', {
    body: 'Hello', client_message_id: 'client-msg-0001',
  });
  assert.equal(duplicate.status, 200, 'retrying the same client_message_id does not duplicate');
  assert.equal((await duplicate.json()).id, firstRow.id);

  const messages = await authFetch(recipientToken, `/api/threads/${threadId}/messages`).then((r) => r.json());
  const list = Array.isArray(messages) ? messages : messages.messages;
  assert.ok(list.some((message) => message.body === 'Hello'), 'recipient receives the text message');

  const beforeReply = await authFetch(senderToken, '/api/threads').then((r) => r.json());
  assert.equal(beforeReply.find((row) => row.id === threadId).request.status, 'pending', 'the request waits while only the sender wrote');

  // The recipient replying accepts the request; no separate Accept call is needed.
  const reply = await authFetch(recipientToken, `/api/threads/${threadId}/messages`, 'POST', { body: 'Hi back' });
  assert.equal(reply.status, 201);
  const senderThreads = await authFetch(senderToken, '/api/threads').then((r) => r.json());
  const senderThread = senderThreads.find((row) => row.id === threadId);
  assert.equal(senderThread.request.status, 'accepted', 'a reply from the recipient accepts the request');
  assert.equal(senderThread.request.from_id, sender.id);
  assert.equal(senderThread.request.to_id, recipient.id);
  assert.equal(senderThread.last_message, 'Hi back');
  const recipientThreads = await authFetch(recipientToken, '/api/threads').then((r) => r.json());
  const recipientThread = recipientThreads.find((row) => row.id === threadId);
  assert.equal(recipientThread.request.status, 'accepted');
  assert.equal(recipientThread.last_message, 'Hi back');
  assert.ok(sender.id);
});

test('DM store sends a local dm- chat through its Worker thread, merges sync rows and accepts server requests', async () => {
  const calls = {
    openThread: [],
    postThreadMessage: [],
    acceptRequest: [],
    declineRequest: [],
  };
  let serverThreads = [];
  let serverRequests = { requests: [] };
  let serverMessages = [];
  const iso = '2026-12-25T10:00:00.000Z';
  const profileState = {
    me: 'me',
    users: {
      me: { id: 'me-id', username: 'me', name: 'Me' },
      bob: { id: 'bob-id', username: 'bob', name: 'Bob' },
    },
    following: {},
    blocked: [],
    closeFriends: [],
  };
  const profileStore = {
    getState: () => profileState,
    setState: (patch) => Object.assign(profileState, patch),
  };
  const giftStoreState = { gifts: [] };
  const api = {
    fetchThreadMessages: async () => serverMessages,
    fetchThreadTyping: async () => [],
    fetchThreads: async () => serverThreads,
    markThreadRead: async () => true,
    openThread: async (peerId) => { calls.openThread.push(peerId); return 'server-thread-1'; },
    postThreadMessage: async (...args) => { calls.postThreadMessage.push(args); return true; },
    postThreadMedia: async () => null,
  };
  const chat = {
    fetchMessageRequests: async () => serverRequests,
    acceptMessageRequest: async (id) => { calls.acceptRequest.push(id); return true; },
    declineMessageRequest: async (id) => { calls.declineRequest.push(id); return true; },
    saveThreadPrefs: async () => true,
    sendVoiceNote: async () => { throw new Error('not used'); },
  };
  const virtual = {
    '@react-native-async-storage/async-storage': { default: { async getItem() { return null; }, async setItem() {}, async removeItem() {} } },
    '@/lib/pushPresentation': { dismissReadPushNotifications: async () => {} },
    '@/store/notificationStore': { useNotificationStore: { getState: () => ({ refresh: async () => {} }) } },
    '@/lib/backgroundContentCache': { freshSection: () => null, readBackgroundContent: async () => null },
    '@/lib/firebase': { auth: { currentUser: { uid: 'me' }, onAuthStateChanged: () => () => {}, authStateReady: async () => {} } },
    'react-native': {
      AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) },
      Platform: { OS: 'ios' },
    },
    zustand: { create: makeStore() },
    '@/lib/chatApi': chat,
    '@/lib/dmData': { DEFAULT_DM_SETTINGS: { readReceipts: true, showTyping: true, quickReactions: [] } },
    '@/lib/dm/format': { previewOf: (message, mine) => ({ text: message.text ?? '', mine }) },
    '@/lib/dm/notifications': { notifyRequest: () => {} },
    '@/data/mockOrganize': { MAX_PINNED: 3, muteLength: () => 0 },
    '@/store/profileStore': { useProfileStore: profileStore, profileSessionReady: async () => {} },
    '@/store/giftStore': { useGiftStore: { getState: () => giftStoreState } },
    '@/store/pollStore': { usePollStore: { getState: () => ({ polls: [], questions: [], quizzes: [] }) } },
    '@/lib/dmApi': api,
    '@/lib/uploads': { uploadMessageFile: async () => ({ key: 'k', url: 'u' }) },
    '@/lib/config': { isApiConfigured: true },
    '@/utils/deepLink': { generatePostLink: (id) => `https://esogram.app/post/${id}`, generateReelLink: (id) => `https://esogram.app/reel/${id}` },
    '@/lib/restrictedActions': { guardRestrictedAction: () => true },
    '@/lib/launchCleanup': { ensureLaunchCleanup: async () => {} },
  };
  const { useDmStore, summarizeThread } = loadTs('store/dmStore.ts', virtual);
  const localId = 'dm-bob-local-1';
  const localThread = {
    id: localId, kind: 'direct', members: ['me', 'bob'], createdAt: iso, lastActivity: iso,
    unread: 0, pinned: false, muted: false, archived: false,
    request: false, hiddenRequest: false, blocked: false, theme: 'default',
  };
  useDmStore.setState({ threads: [localThread], messages: { [localId]: [] }, drafts: {}, typing: {} });
  const tick = () => new Promise((resolve) => setTimeout(resolve, 25));

  useDmStore.getState().send(localId, { kind: 'text', text: 'Hello from local chat' });
  await tick();
  assert.deepEqual(calls.openThread, ['bob-id'], 'local chat opens the real Worker thread before sending');
  assert.equal(calls.postThreadMessage.length, 1);
  assert.equal(calls.postThreadMessage[0][0], 'server-thread-1', 'text posts to the Worker thread id');
  assert.equal(calls.postThreadMessage[0][1], 'Hello from local chat');
  assert.equal(calls.postThreadMessage[0][2], undefined);
  assert.equal(typeof calls.postThreadMessage[0][3], 'string', 'text sends a client_message_id for safe retry');
  const afterSend = useDmStore.getState();
  assert.equal(afterSend.threads[0].serverId, 'server-thread-1');
  assert.equal(afterSend.messages[localId].length, 1);
  assert.equal(afterSend.messages[localId][0].status, 'sent', 'bubble is Sent after Worker accepts it');

  // A gift card whose gift exists in the gift store is delivered as a local card.
  giftStoreState.gifts = [{ id: 'gift-1', name: 'Rose', emoji: '🌹', priceCoins: 5 }];
  useDmStore.getState().send(localId, { kind: 'gift', interactionId: 'gift-1' });
  assert.equal(useDmStore.getState().messages[localId].at(-1)?.status, 'sent', 'gift card is sent when its gift exists');
  assert.equal(useDmStore.getState().messages[localId].at(-1)?.kind, 'gift', 'gift card keeps its kind');
  assert.equal(useDmStore.getState().messages[localId].at(-1)?.interactionId, 'gift-1', 'gift card points at the gift id');

  // A rich card without its interaction or data is still failed.
  useDmStore.getState().send(localId, { kind: 'gift', interactionId: 'missing' });
  assert.equal(useDmStore.getState().messages[localId].at(-1)?.status, 'failed', 'unknown gift interaction fails');

  // A sticker card is delivered from its glyph.
  useDmStore.getState().send(localId, { kind: 'sticker', text: '😀' });
  assert.equal(useDmStore.getState().messages[localId].at(-1)?.status, 'sent', 'sticker card is sent from its glyph');

  // A live location needs a position.
  useDmStore.getState().send(localId, { kind: 'live_location', liveUntil: '2026-12-26T10:00:00.000Z' });
  assert.equal(useDmStore.getState().messages[localId].at(-1)?.status, 'failed', 'live location without a position fails');

  // A local rich card survives a message reload when the server has no row for it.
  await useDmStore.getState().loadMessages(localId);
  assert.ok(
    useDmStore.getState().messages[localId].some((row) => row.kind === 'gift'),
    'local gift card survives a message reload'
  );
  assert.ok(
    useDmStore.getState().messages[localId].some((row) => row.kind === 'sticker'),
    'local sticker card survives a message reload'
  );

  // A fresh local chat syncs with the server row and keeps its local route id.
  const syncLocal = {
    ...localThread, id: 'dm-bob-local-2', lastActivity: '2026-12-25T09:00:00.000Z',
  };
  useDmStore.setState({ threads: [syncLocal], messages: { [syncLocal.id]: [] }, drafts: {}, typing: {} });
  serverThreads = [{
    id: 'server-thread-2', created_at: iso, last_message_at: iso, last_message: 'Hey',
    last_kind: 'text', last_sender: 'bob', unread_count: 1, peer: { username: 'bob', avatar_url: null },
    request: { id: 'req-2', status: 'pending', from_id: 'bob-id' },
  }];
  serverRequests = {
    requests: [{
      id: 'req-2', threadId: 'server-thread-2', status: 'pending', createdAt: iso,
      from: { username: 'bob', avatarUrl: null },
    }],
  };
  await useDmStore.getState().syncThreads();
  let merged = useDmStore.getState().threads;
  assert.equal(merged.length, 1, 'local chat is merged with the server thread instead of duplicated');
  assert.equal(merged[0].id, syncLocal.id);
  assert.equal(merged[0].serverId, 'server-thread-2');
  assert.equal(merged[0].request, true, 'incoming pending request stays a request');
  assert.equal(merged[0].requestId, 'req-2');

  useDmStore.getState().acceptRequest(syncLocal.id);
  await tick();
  assert.deepEqual(calls.acceptRequest, ['req-2'], 'Accept updates the Worker message request');
  merged = useDmStore.getState().threads;
  assert.equal(merged[0].request, false);
  assert.equal(merged[0].requestId, undefined);
  assert.equal(merged[0].serverId, 'server-thread-2');

  // An outgoing pending request is not an incoming request: it stays in my
  // inbox, fills the peer avatar, and clears as soon as the peer replies.
  useDmStore.setState({ threads: [], messages: {}, drafts: {}, typing: {} });
  serverRequests = { requests: [] };
  serverThreads = [{
    id: 'server-thread-3', created_at: iso, last_message_at: iso, last_message: 'Hi there',
    last_kind: 'text', last_sender: 'me', unread_count: 0,
    peer: { username: 'bob', avatar_url: 'https://cdn.example/bob.jpg' },
    request: { id: 'req-3', status: 'pending', from_id: 'me-id', to_id: 'bob-id' },
  }];
  await useDmStore.getState().syncThreads();
  merged = useDmStore.getState().threads;
  assert.equal(merged[0].request, true, 'my own pending request is marked pending');
  assert.equal(merged[0].requestIncoming, false, 'my own pending request is outgoing, not incoming');
  assert.equal(merged[0].requestId, 'req-3');
  assert.equal(profileState.users.bob.avatar, 'https://cdn.example/bob.jpg', 'the thread list fills the peer avatar');
  serverMessages = [{ id: 'msg-bob-1', username: 'bob', body: 'Hey back', kind: 'text', created_at: iso, is_mine: false, seen: false }];
  await useDmStore.getState().loadMessages('server-thread-3');
  merged = useDmStore.getState().threads;
  assert.equal(merged[0].request, false, 'a reply from bob clears the sender request bar');
  assert.equal(merged[0].requestIncoming, undefined);

  // A thread saved before the profile handle was ready gets repaired on sync.
  useDmStore.setState({
    threads: [{ ...localThread, id: 'server-thread-3', serverId: 'server-thread-3', request: false, members: ['', 'bob'] }],
    messages: {}, drafts: {}, typing: {},
  });
  await useDmStore.getState().syncThreads();
  merged = useDmStore.getState().threads;
  assert.deepEqual(merged[0].members, ['me', 'bob'], 'sync repairs direct thread members');
  assert.equal(summarizeThread({ messages: {} }, merged[0]).name, 'bob', 'the inbox row names the peer, not Conversation');

  // A newer Worker preview wins over an older saved message bubble until the
  // conversation is opened and loadMessages fills the newer reply.
  const freshThread = { ...merged[0], lastPreview: 'Newest reply', lastPreviewAt: '2026-12-25T11:00:00.000Z' };
  const stale = summarizeThread({
    messages: {
      [freshThread.id]: [{ id: 'old-1', threadId: freshThread.id, senderId: 'bob', kind: 'text', text: 'Old reply', reactions: {}, status: 'sent', createdAt: '2026-12-25T10:00:00.000Z' }],
    },
  }, freshThread);
  assert.equal(stale.preview, 'Newest reply', 'the inbox preview uses the newest Worker reply');
});

test('accepting a request does not create a fake message bubble; UI keeps the Instagram-style layout', () => {
  const dmSource = read('store/dmStore.ts');
  const requestSource = read('store/requestStore.ts');
  const bubble = read('components/dm/MessageBubble.tsx');
  const composer = read('components/dm/Composer.tsx');
  const header = read('components/dm/ChatHeader.tsx');
  const screen = read('app/direct/t/[threadId]/index.tsx');

  assert.ok(dmSource.includes('resolveWorkerThreadId'));
  assert.ok(dmSource.includes('serverId?: string;') || read('lib/dmData.ts').includes('serverId?: string;'));
  assert.ok(dmSource.includes('openChatWith: async (username) =>'));
  assert.ok(dmSource.includes('fetchMessageRequests'));
  assert.ok(dmSource.includes('acceptMessageRequest(requestId)'));
  assert.ok(dmSource.includes('declineMessageRequest(requestId)'));
  assert.ok(!requestSource.includes("store.send(threadId, { kind: 'text', text: 'I accepted your message request.' })"));
  assert.ok(!bubble.includes("' · Sent'"), 'sent bubbles do not show extra Sent text');
  assert.ok(composer.includes('placeholder="Message..."'));
  assert.ok(screen.includes('item.serverId === routeThreadId'), 'server notification links find the local chat id');
  assert.ok((header.match(/touchSize=\{38\}/g) ?? []).length >= 5, 'header keeps large icon targets');

  const accepted = [];
  const { useRequestActions } = loadTs('store/requestStore.ts', {
    react: { useMemo: (fn) => fn() },
    '@/data/mockRequests': { previewLabel: () => '', threadHasLink: () => false, looksLikeSpam: () => false },
    '@/store/dmStore': {
      useDmStore: {
        getState: () => ({
          acceptRequest: (id) => { accepted.push(id); },
          send: () => { throw new Error('accept must not send a fake message'); },
        }),
      },
    },
    '@/store/blockedStore': { useBlockedStore: { getState: () => ({ blockUser: () => {} }) } },
    '@/store/profileStore': { useProfileStore: { getState: () => ({}) } },
  });
  const actions = useRequestActions();
  assert.equal(actions.acceptRequest('thread-1'), 'thread-1');
  assert.deepEqual(accepted, ['thread-1']);
});
