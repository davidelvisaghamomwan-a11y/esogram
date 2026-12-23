import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { AUTO_MUSIC_TTL_MS, rankAutoMusic } from '../lib/autoMusicRanking.js';
import { recommendAutoMusic, saveAutoMusicDismissal, pruneAutoMusic, readAutoMusicDismissal } from '../worker/src/auto-music.js';

const track = (id, artist = id, extra = {}) => ({ id, title: id, artist, durationSec: 90, ...extra });
const input = { userId: 'first', mediaType: 'video', durationSec: 75, locale: 'en-GB' };

test('ranking weighs mood, affinity, trend, and playable duration with stable alternatives', () => {
  const pool = [
    track('short', 'one', { durationSec: 1 }),
    track('calm', 'two', { tags: ['ambient'] }),
    track('saved', 'three'),
    track('hot', 'four', { postsCount: 250 }),
  ];
  const calmContext = { ...input, dominantMood: 'Ambient' };
  const calm = rankAutoMusic(pool.filter((row) => row.id !== 'hot'), calmContext);
  assert.equal(calm.primaryTrack.id, 'calm');
  assert.equal(calm.reasonTag, 'mood_match');
  assert.equal(rankAutoMusic(pool, input).primaryTrack.id, 'hot');
  assert.equal(rankAutoMusic(pool.slice(0, 3), { ...input, affinityAudioIds: ['saved'] }).primaryTrack.id, 'saved');
  assert.deepEqual(rankAutoMusic([...pool].reverse(), input), rankAutoMusic(pool, input));
  assert.ok(calm.confidence > 0 && calm.confidence < 1);
  assert.equal(rankAutoMusic([track('short', 'same', { durationSec: 1 }), track('long', 'same')], input).primaryTrack.id, 'long');
});

test('large catalogues exclude the last 30 IDs; small pools can relax the track cooldown', () => {
  const pool = Array.from({ length: 33 }, (_, i) => track(`song-${i}`));
  const recentAudioIds = pool.slice(0, 30).map((row) => row.id);
  const strongRecent = { ...pool[0], postsCount: 5000 };
  const result = rankAutoMusic([strongRecent, ...pool.slice(1), strongRecent], { ...input, recentAudioIds });
  for (const row of [result.primaryTrack, ...result.alternatives]) assert.ok(!recentAudioIds.includes(row.id));
  assert.equal(rankAutoMusic([strongRecent], { ...input, recentAudioIds }).reasonTag, 'limited_catalog');
});

test('artist streaks break even in small catalogues, alternatives prefer different artists', () => {
  const pool = [track('hot', 'Same', { postsCount: 2000 }), track('same2', 'Same'), track('another'), track('fourth')];
  const result = rankAutoMusic(pool, input);
  assert.equal(result.primaryTrack.id, 'hot');
  assert.equal(result.alternatives.at(-1).id, 'same2');
  const repeated = { ...input, recentArtists: ['same', 'SAME'] };
  assert.notEqual(rankAutoMusic(pool, repeated).primaryTrack.artist, 'Same');
  assert.equal(rankAutoMusic(pool.slice(0, 2), repeated).primaryTrack, null);
});

test('D1 caches matching requests per account, expires them and adapts after a dismissal', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../worker/schema.sql', import.meta.url), 'utf8'));
  db.exec(readFileSync(new URL('../worker/migrations/0002_auto_music.sql', import.meta.url), 'utf8'));
  db.exec(`INSERT INTO users (id, username, display_name, email, created_at) VALUES ('first', 'first', 'First', 'a@example.test', '2026-01-01'), ('second', 'second', 'Second', 'b@example.test', '2026-01-01')`);
  const adapter = {
    prepare(sql) {
      const statement = db.prepare(sql);
      let args = [];
      return { bind(...values) { args = values; return this; }, async run() { return statement.run(...args); },
        async execute() { return /^SELECT/.test(sql) ? { results: statement.all(...args) } : this.run(); } };
    },
    batch: async (statements) => Promise.all(statements.map((statement) => statement.execute())),
  };
  let loads = 0;
  const load = async () => { loads++; return [track('suggested', 'artist', { postsCount: 2000 }), track('fresh')]; };
  const now = 2_000_000;
  assert.equal((await recommendAutoMusic(adapter, 'first', input, load, now)).primaryTrack.id, 'suggested');
  await recommendAutoMusic(adapter, 'first', input, load, now + 1);
  assert.equal(loads, 1);
  await recommendAutoMusic(adapter, 'second', input, load, now + 2);
  assert.equal(loads, 2);
  assert.equal(readAutoMusicDismissal({ trackId: 'bad/path' }), null);
  await saveAutoMusicDismissal(adapter, 'first', { id: 'suggested', artist: 'artist' }, now + 3);
  assert.equal((await recommendAutoMusic(adapter, 'first', input, load, now + 4)).primaryTrack.id, 'fresh');
  assert.equal((await recommendAutoMusic(adapter, 'second', input, load, now + 4)).primaryTrack.id, 'suggested');
  assert.equal(loads, 3);
  await recommendAutoMusic(adapter, 'second', input, load, now + AUTO_MUSIC_TTL_MS + 2);
  assert.equal(loads, 4);
  await pruneAutoMusic(adapter, now + 31 * 86_400_000);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM auto_music_cache').get().count, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM auto_music_dismissals').get().count, 0);
  db.close();
});
