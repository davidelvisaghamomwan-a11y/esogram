import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const source = readFileSync(new URL('../worker/src/index.js', import.meta.url), 'utf8');
const start = source.indexOf('async function deliverAds(');
const end = source.indexOf('\n/* -------------------------------------------------------------------------- */', start);
assert.ok(start >= 0 && end > start);
const db = new DatabaseSync(':memory:');
db.exec(`
  CREATE TABLE users (id TEXT, username TEXT, avatar_key TEXT);
  CREATE TABLE ads (id TEXT, advertiser_id TEXT, title TEXT, description TEXT, media_url TEXT,
    media_type TEXT, cta_type TEXT, cta_url TEXT, placement TEXT, pricing TEXT, bid_cents INTEGER,
    source TEXT, advertiser_label TEXT, advertiser_avatar_key TEXT, status TEXT, start_at TEXT,
    end_at TEXT, spent_cents INTEGER, budget_cents INTEGER, created_at TEXT);
  CREATE TABLE advertiser_payments (id TEXT, ad_id TEXT, status TEXT);
  INSERT INTO users VALUES ('admin','private_admin','admin-avatar'), ('seller','seller','seller-avatar');
  INSERT INTO ads VALUES
    ('platform-logo','admin','Platform','', 'video', 'VIDEO','LEARN_MORE','https://example.com','REELS','CPM',1,'PLATFORM','Brand','brand-logo','ACTIVE',NULL,NULL,0,100,'2026-01-01'),
    ('platform-default','admin','Platform default','', 'video', 'VIDEO','LEARN_MORE','https://example.com','REELS','CPM',1,'PLATFORM','Esogram',NULL,'ACTIVE',NULL,NULL,0,100,'2026-01-02'),
    ('paid','seller','Paid','', 'video', 'VIDEO','LEARN_MORE','https://example.com','REELS','CPM',1,'ADVERTISER',NULL,NULL,'ACTIVE',NULL,NULL,0,100,'2026-01-03');
  INSERT INTO advertiser_payments VALUES ('payment','paid','paid');
  ALTER TABLE ads ADD COLUMN target_audience_json TEXT;
`);
const deliver = new Function('requireUser', 'all', 'json', 'HttpError', 'now', 'mediaUrl', 'isStaffAccount', 'adSettingsFor', 'adList', 'adPlacementList',
  `${source.slice(start, end)} return deliverAds;`)(
  async () => ({ id: 'viewer' }),
  async (_env, sql, ...args) => db.prepare(sql).all(...args),
  (value) => value,
  class HttpError extends Error {},
  () => '2026-02-01',
  (_request, key) => `media:${key}`,
  async () => false, async () => ({}), () => [], (row) => [row.placement],
);
const { ads } = await deliver(new Request('https://example.com/api/ads/delivery?placement=REELS'), {});
assert.equal(ads.length, 3);
assert.equal(ads[0].advertiser_label, 'Brand');
assert.equal(ads[0].advertiser_avatar_url, 'media:brand-logo');
assert.equal(ads[0].advertiser_username, null);
assert.equal(ads[1].advertiser_avatar_url, null);
assert.equal(ads[1].advertiser_username, null);
assert.equal(ads[2].advertiser_label, 'seller');
assert.equal(ads[2].advertiser_avatar_url, null); // Main serves campaign logos, never account avatars.
assert.equal(ads[2].advertiser_username, 'seller');
console.log('Platform ads use campaign identity; paid advertiser identity remains intact');
