/**
 * Seeds and smoke-tests the Worker API.
 *
 *   node scripts/seed-api.mjs https://esogram-api-7rwbs1-preview.freebuff.site
 *
 * Creates demo users, uploads a few bundled images to R2, publishes posts,
 * follows, likes, a comment, a story and a DM thread, then reads everything
 * back. Safe to run twice: existing accounts are logged into instead.
 */
import { readFile } from 'node:fs/promises';
import { firebaseToken } from './firebase-auth.mjs';

const BASE = (process.argv[2] ?? process.env.API_BASE ?? '').replace(/\/+$/, '');
if (!BASE) {
  console.error('usage: node scripts/seed-api.mjs <api-base-url>');
  process.exit(1);
}

const results = [];
const log = (label, value) => {
  results.push({ label, value });
  console.log(`${label}: ${typeof value === 'string' ? value : JSON.stringify(value)}`);
};

async function call(path, { method = 'GET', token, body, form } = {}) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (body) headers['content-type'] = 'application/json';
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: form ?? (body ? JSON.stringify(body) : undefined),
  });
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!response.ok) {
    const message = data?.error?.message ?? text.slice(0, 120);
    throw new Error(`${method} ${path} -> ${response.status} ${message}`);
  }
  return data;
}

async function ensureUser(username, password, displayName) {
  const token = await firebaseToken(`${username}@esogram.test`, password);
  try {
    const created = await call('/api/auth/register', {
      method: 'POST',
      token,
      body: { username, display_name: displayName },
    });
    return { token, user: created.user };
  } catch (err) {
    if (!String(err.message).includes('409')) throw err;
    const me = await call('/api/me', { token });
    return { token, user: me.user };
  }
}

async function uploadImage(token, file, kind = 'post') {
  const bytes = await readFile(file);
  const form = new FormData();
  const type = file.endsWith('.png') ? 'image/png' : 'image/jpeg';
  form.append('file', new Blob([bytes], { type }), file.split('/').pop());
  form.append('kind', kind);
  return call('/api/uploads', { method: 'POST', token, form });
}

async function setAvatar(token, file) {
  const bytes = await readFile(file);
  const form = new FormData();
  const type = file.endsWith('.png') ? 'image/png' : 'image/jpeg';
  form.append('file', new Blob([bytes], { type }), file.split('/').pop());
  return call('/api/me/avatar', { method: 'POST', token, form });
}

async function main() {
  const health = await call('/api/health');
  log('health', health.ok);

  const craby = await ensureUser('crabyatwork', 'crabby12345', 'Craby At Work');
  const shin = await ensureUser('shinchan', 'shinchan12345', 'Shin Chan');
  const billa = await ensureUser('billa_bad', 'billa12345', 'Billa Bad');
  const demo = await ensureUser('demo', 'demo12345', 'Demo User');
  log('users', [craby.user.username, shin.user.username, billa.user.username, demo.user.username].join(', '));

  await setAvatar(craby.token, 'assets/images/profile6.jpg');
  await setAvatar(shin.token, 'assets/images/profile2.jpg');
  await setAvatar(billa.token, 'assets/images/profile3.jpg');
  await setAvatar(demo.token, 'assets/images/profile4.jpg');
  const avatarCheck = await call('/api/users/demo', { token: demo.token });
  log('avatars', avatarCheck.user.avatar_url ?? 'missing');

  const seedPosts = [
    { token: craby.token, file: 'assets/images/profile6.jpg', caption: 'Working as hard as my shell', tags: ['shellfish', 'work'], comments: [shin.token, billa.token] },
    { token: shin.token, file: 'assets/images/profile2.jpg', caption: 'Cabin crew life', tags: ['planes', 'airports'], comments: [craby.token] },
    { token: billa.token, file: 'assets/images/profile3.jpg', caption: 'Black orange', tags: ['newyear', 'colour'], comments: [] },
    { token: demo.token, file: 'assets/images/profile4.jpg', caption: 'Window seat again', tags: ['planes', 'travel'], comments: [shin.token] },
  ];

  const created = [];
  for (const seed of seedPosts) {
    const upload = await uploadImage(seed.token, seed.file);
    const post = await call('/api/posts', {
      method: 'POST',
      token: seed.token,
      body: {
        image_key: upload.key,
        media_type: 'image',
        caption: seed.caption,
        tags: seed.tags,
      },
    });
    created.push(post);
    log('post', `${post.id.slice(0, 8)} ${post.username} ${post.caption}`);
  }

  // Seeding twice would otherwise leave duplicate demo posts in the feed.
  const seenCaptions = new Set();
  let removed = 0;
  for (const account of [craby, shin, billa, demo]) {
    const posts = await call(`/api/users/${account.user.username}/posts?limit=60`, {
      token: account.token,
    });
    for (const post of posts) {
      const key = `${post.username}:${post.caption}`;
      if (!seenCaptions.has(key)) {
        seenCaptions.add(key);
        continue;
      }
      await call(`/api/posts/${post.id}`, { method: 'DELETE', token: account.token });
      removed += 1;
    }
  }
  log('duplicates removed', removed);

  const mediaResponse = await fetch(`${BASE}/media/${created[0].image_key}`);
  log('media', `${mediaResponse.status} ${mediaResponse.headers.get('content-type')} ${(await mediaResponse.arrayBuffer()).byteLength}B`);

  await call(`/api/posts/${created[0].id}/like`, { method: 'POST', token: shin.token, body: { liked: true } });
  await call(`/api/posts/${created[0].id}/like`, { method: 'POST', token: billa.token, body: { liked: true } });
  await call(`/api/posts/${created[1].id}/like`, { method: 'POST', token: craby.token, body: { liked: true } });
  await call(`/api/posts/${created[0].id}/save`, { method: 'POST', token: demo.token, body: { saved: true } });
  log('likes/saves', 'ok');

  for (const token of [shin.token, billa.token]) {
    await call(`/api/posts/${created[0].id}/comments`, {
      method: 'POST',
      token,
      body: { body: token === shin.token ? 'This is everything 😂' : 'Shell yeah 🐚' },
    });
  }
  await call(`/api/posts/${created[1].id}/comments`, { method: 'POST', token: craby.token, body: { body: 'Colours are unreal' } });
  const comments = await call(`/api/posts/${created[0].id}/comments`);
  log('comments', comments.length);

  await call(`/api/users/${craby.user.id}/follow`, { method: 'POST', token: shin.token, body: { following: true } });
  await call(`/api/users/${craby.user.id}/follow`, { method: 'POST', token: billa.token, body: { following: true } });
  await call(`/api/users/${craby.user.id}/follow`, { method: 'POST', token: demo.token, body: { following: true } });
  const profile = await call('/api/users/crabyatwork', { token: demo.token });
  log('profile', `${profile.follower_count} followers, ${profile.is_following ? 'following' : 'not following'}`);

  const home = await call('/api/home?limit=10', { token: demo.token });
  log('home', `${home.posts.length} posts, ${home.stories.length} stories`);
  const first = home.posts[0];
  log('home post shape', `${first.username} ${first.like_count} likes ${first.comments.length} comments liked=${first.liked_by_me}`);

  const explore = await call('/api/explore?limit=10', { token: demo.token });
  log('explore', explore.length);

  const search = await call('/api/search?q=planes', { token: demo.token });
  log('search planes', `${search.users.length} users, ${search.hashtags.join('/')}, ${search.posts.length} posts`);
  const suggestions = await call('/api/search/suggestions', { token: demo.token });
  log('suggestions', `${suggestions.users.length} users, ${suggestions.hashtags.length} tags`);

  const storyUpload = await uploadImage(craby.token, 'assets/images/profile5.jpg', 'story');
  await call('/api/stories', { method: 'POST', token: craby.token, body: { media_key: storyUpload.key } });
  const stories = await call('/api/stories', { token: demo.token });
  log('stories', stories.length);
  if (stories[0]) await call(`/api/stories/${stories[0].id}/seen`, { method: 'POST', token: demo.token });

  // One story per account: each account drops its own older copies.
  for (const account of [craby, shin, billa, demo]) {
    const own = (await call('/api/stories', { token: account.token })).filter((s) => s.is_mine);
    for (const extra of own.slice(1)) {
      await call(`/api/stories/${extra.id}`, { method: 'DELETE', token: account.token });
    }
  }

  const thread = await call('/api/threads', { method: 'POST', token: demo.token, body: { user_id: shin.user.id } });
  await call(`/api/threads/${thread.id}/messages`, { method: 'POST', token: demo.token, body: { body: 'Hey, is the 6pm slot free?' } });
  await call(`/api/threads/${thread.id}/messages`, { method: 'POST', token: shin.token, body: { body: 'It is — see you there!' } });
  const messages = await call(`/api/threads/${thread.id}/messages`, { token: demo.token });
  log('messages', messages.length);
  const threads = await call('/api/threads', { token: demo.token });
  log('threads', `${threads.length} (last: ${threads[0]?.last_message})`);

  const notifications = await call('/api/notifications', { token: craby.token });
  log('notifications', notifications.map((n) => n.type).join(', '));

  const me = await call('/api/me', { token: demo.token });
  log('me', `${me.user.username} posts=${me.user.post_count} followers=${me.user.follower_count}`);
  log('login check', 'demo@esogram.test / demo12345');

  console.log('\nSEED_OK');
}

main().catch((err) => {
  console.error('SEED_FAILED', err.message);
  process.exit(1);
});
