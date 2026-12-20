import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

// Exercise actual Worker SQL and serialization against a disposable D1-like fixture.
let source = readFileSync(new URL('../worker/src/index.js', import.meta.url), 'utf8')
  .replace(/^import .*?;\n/gm, '');
source = `const AI_CHARACTER_SCHEMA=[], aiCharacterRoutes=()=>[], ensureAiCharacterPhotoColumns=()=>{},
createCoinCheckout=()=>{},createAdvertiserCheckout=()=>{},createSubscriptionCheckout=()=>{},createSubscriptionPortal=()=>{},getSubscriptionStatus=()=>{},subscriptionReturn=()=>{},handleStripeWebhook=()=>{},checkoutReturn=()=>{},checkoutCancel=()=>{},
createCreatorPayoutOnboarding=()=>{},creatorPayoutStatus=()=>{},creatorPayoutReturn=()=>{},scanMediaWithSightengine=()=>{},classifySightengineResult=()=>{};\n` + source;
const start = source.indexOf('async function currentUser(request, env) {');
const end = source.indexOf('\nasync function requireUser(request, env)', start);
assert.ok(start >= 0 && end > start);
source = source.slice(0, start) + `async function currentUser(request, env) {
  const id = request.headers.get('x-test-user');
  return id ? one(env, 'SELECT * FROM users WHERE id = ?', id) : null;
}\n` + source.slice(end);
source += '\nexport { discoverExplore, discoverSearch, discoverHashtag, discoverLocation };\n';
const handlers = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const db = new DatabaseSync(':memory:');
db.exec(`
  CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT, display_name TEXT, avatar_key TEXT, is_private INTEGER, is_verified INTEGER, deactivated_at TEXT, deletion_requested_at TEXT, created_at TEXT);
  CREATE TABLE posts (id TEXT PRIMARY KEY, user_id TEXT, image_key TEXT, poster_key TEXT, media_type TEXT, thumb_key TEXT, preview_key TEXT, mime_type TEXT, original_bytes INTEGER, optimized_bytes INTEGER, original_width INTEGER, original_height INTEGER, optimized_width INTEGER, optimized_height INTEGER, duration_ms INTEGER, frame_rate REAL, compression_format TEXT, quality REAL, upload_status TEXT, caption TEXT, tags TEXT, location_id TEXT, audio_track_id TEXT, audio_title TEXT, audio_artist TEXT, audio_artwork_url TEXT, audio_start_at REAL, audio_duration REAL, video_volume REAL, music_volume REAL, music_muted INTEGER DEFAULT 0, created_at TEXT, deleted_at TEXT, moderation_status TEXT);
  CREATE TABLE locations (id TEXT PRIMARY KEY, name TEXT);
  CREATE TABLE likes (post_id TEXT, user_id TEXT);
  CREATE TABLE saves (post_id TEXT, user_id TEXT);
  CREATE TABLE follows (follower_id TEXT, following_id TEXT);
  CREATE TABLE user_blocks (blocker_id TEXT, blocked_id TEXT);
  CREATE TABLE post_media (post_id TEXT, position INTEGER, image_key TEXT, media_type TEXT, poster_key TEXT, thumb_key TEXT, preview_key TEXT);
  CREATE TABLE comments (id TEXT, post_id TEXT, user_id TEXT, body TEXT, created_at TEXT, deleted_at TEXT);
  INSERT INTO users VALUES
    ('viewer','viewer','Viewer',NULL,0,0,NULL,NULL,'2026'),
    ('public','public','Public person',NULL,0,0,NULL,NULL,'2026'),
    ('private','private','Private person',NULL,1,0,NULL,NULL,'2026'),
    ('followed','followed','Followed person',NULL,0,0,NULL,NULL,'2026'),
    ('blocked','blocked','Blocked person',NULL,0,0,NULL,NULL,'2026'),
    ('inactive','inactive','Inactive person',NULL,0,0,'2026',NULL,'2026');
  INSERT INTO follows VALUES ('viewer','followed'), ('viewer','private');
  INSERT INTO user_blocks VALUES ('blocked','viewer');
  INSERT INTO posts(id,user_id,image_key,poster_key,media_type,caption,tags,created_at,moderation_status) VALUES
    ('a','public','post/public/a.jpg',NULL,'image','first','nature,naturephotography','2026-01-01','approved'),
    ('b','public','post/public/b.mp4','post/public/b.jpg','video','second','nature','2026-02-01','approved'),
    ('c','public','post/public/c.jpg',NULL,'image','third','naturelovers','2026-03-01','approved'),
    ('private-post','private','post/private/a.jpg',NULL,'image','','nature','2026-03-01','approved'),
    ('followed-post','followed','post/followed/a.jpg',NULL,'image','','nature','2026-03-01','approved'),
    ('blocked-post','blocked','post/blocked/a.jpg',NULL,'image','','nature','2026-03-01','approved'),
    ('inactive-post','inactive','post/inactive/a.jpg',NULL,'image','','nature','2026-03-01','approved'),
    ('sensitive-post','public','post/public/s.jpg',NULL,'image','','nature','2026-03-01','sensitive');
  UPDATE posts SET location_id = 'park';
  INSERT INTO post_media VALUES ('a',1,'post/public/slide.jpg','image',NULL,NULL,NULL);
  INSERT INTO likes VALUES ('a','public'),('a','private'),('b','public');
`);
const DB = { prepare(sql) {
  let params = [];
  return {
    bind(...args) { params = args; return this; },
    async first() { return db.prepare(sql).get(...params) ?? null; },
    async all() { return { results: db.prepare(sql).all(...params) }; },
  };
} };
const env = { DB };
const request = (path, user = 'viewer') => new Request(`http://localhost:8789${path}`, { headers: user ? { 'x-test-user': user } : {} });
const data = async (response) => response.json();

if (process.argv.includes('--preview')) {
  createServer(async (req, res) => {
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,OPTIONS' };
    if (req.method === 'OPTIONS') { res.writeHead(204, headers).end(); return; }
    const url = new URL(req.url, 'http://localhost:8789');
    try {
      let response;
      if (url.pathname === '/api/discover/explore') response = await handlers.discoverExplore(request(req.url), env);
      else if (url.pathname === '/api/discover/search') response = await handlers.discoverSearch(request(req.url), env);
      else if (url.pathname.startsWith('/api/discover/hashtags/')) response = await handlers.discoverHashtag(request(req.url), env, { tag: url.pathname.split('/').pop() });
      else if (url.pathname.startsWith('/api/discover/locations/')) response = await handlers.discoverLocation(request(req.url), env, { id: url.pathname.split('/').pop() });
      else if (url.pathname === '/api/locations/search' || url.pathname === '/api/locations/nearby' || url.pathname === '/api/locations/park' || url.pathname === '/api/locations/high-line') {
        const place = { id: 'park', name: 'Central Park', address: 'New York', city: 'New York', country: 'USA', lat: 40.78, lng: -73.96, postsCount: 2 };
        const highLine = { id: 'high-line', name: 'The High Line', address: 'New York', city: 'New York', country: 'USA', lat: 40.75, lng: -74, postsCount: 0 };
        const output = url.pathname.endsWith('/park') ? place : url.pathname.endsWith('/high-line') ? highLine : [place, highLine].filter((item) => item.name.toLowerCase().includes((url.searchParams.get('q') || '').toLowerCase()));
        res.writeHead(200, { ...headers, 'content-type': 'application/json' }); res.end(JSON.stringify(output)); return;
      }
      else if (url.pathname.startsWith('/media/')) {
        res.writeHead(200, { ...headers, 'Content-Type': 'image/svg+xml' });
        res.end('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="#5f8065"/></svg>');
        return;
      } else { res.writeHead(404, headers).end(); return; }
      res.writeHead(response.status, { ...headers, 'content-type': 'application/json' });
      res.end(await response.text());
    } catch (error) { res.writeHead(error.status || 500, headers).end(JSON.stringify({ error: { message: error.message } })); }
  }).listen(8789, '127.0.0.1', () => console.log('Discovery fixture ready on port 8789'));
} else {
  const place = await data(await handlers.discoverLocation(request('/api/discover/locations/park'), env, { id: 'park' }));
  assert.deepEqual(place.posts.map((post) => post.id), ['private-post','followed-post','c','b','a']);
  const anonymousPlace = await data(await handlers.discoverLocation(request('/api/discover/locations/park', null), env, { id: 'park' }));
  assert.deepEqual(anonymousPlace.posts.map((post) => post.id), ['followed-post','c','blocked-post','b','a']);
  await assert.rejects(() => handlers.discoverLocation(request('/api/discover/locations/%'), env, { id: '%' }), (error) => error.status === 400);
  const explore = await data(await handlers.discoverExplore(request('/api/discover/explore'), env));
  assert.deepEqual(explore.posts.map((post) => post.id), ['a', 'b', 'c']);
  assert.equal(explore.posts[0].carousel.length, 1);
  const result = await data(await handlers.discoverSearch(request('/api/discover/search?q=%23nature'), env));
  assert.deepEqual(result.users, []);
  assert.deepEqual(result.hashtags.map((tag) => [tag.name, tag.postsCount]), [['nature',4],['naturelovers',1],['naturephotography',1]]);
  const publicOnly = await data(await handlers.discoverSearch(request('/api/discover/search?q=nature', null), env));
  assert.deepEqual(publicOnly.hashtags.map((tag) => [tag.name, tag.postsCount]), [['nature',4],['naturelovers',1],['naturephotography',1]]);
  const people = await data(await handlers.discoverSearch(request('/api/discover/search?q=person'), env));
  assert.ok(people.users.some((user) => user.username === 'public'));
  assert.ok(!people.users.some((user) => ['blocked', 'inactive'].includes(user.username)));
  const feed = (tab, user = 'viewer', tag = 'nature') => handlers.discoverHashtag(request(`/api/discover/hashtags/${tag}?tab=${tab}`, user), env, { tag });
  assert.deepEqual((await data(await feed('top'))).posts.map((post) => post.id), ['a','b','private-post','followed-post']);
  assert.deepEqual((await data(await feed('recent'))).posts.map((post) => post.id), ['private-post','followed-post','b','a']);
  assert.deepEqual((await data(await feed('reels'))).posts.map((post) => post.id), ['b']);
  assert.deepEqual((await data(await feed('top', null))).posts.map((post) => post.id), ['a','b','followed-post','blocked-post']);
  await assert.rejects(feed('invalid'), (error) => error.status === 400);
  assert.deepEqual((await data(await feed('top', 'viewer', 'naturelovers'))).posts.map((post) => post.id), ['c']);
  assert.deepEqual((await data(await handlers.discoverSearch(request('/api/discover/search?q=%25'), env))).hashtags, []);
  db.prepare("UPDATE posts SET tags = 'nature,nature,NATURE' WHERE id = 'a'").run();
  assert.equal((await data(await handlers.discoverSearch(request('/api/discover/search?q=nature'), env))).hashtags[0].postsCount, 4);
  for (let i = 0; i < 40; i++) db.prepare(
    "INSERT INTO posts(id,user_id,image_key,media_type,tags,created_at,moderation_status) VALUES (?,?,?,?,?,?,?)"
  ).run(`batch-${i}`, 'public', `post/public/${i}.jpg`, 'image', 'limitcase', '2026-04-01', 'approved');
  assert.equal((await data(await feed('recent', 'viewer', 'limitcase'))).posts.length, 30);
  console.log('Discovery ordering, exact tag matching, privacy, blocked accounts, counts and limits passed.');
}
