import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  countLabel,
  formatBytes,
  formatCompactBytes,
  formatDateKey,
  formatHour,
  formatStorageDecimal,
  groupD1Tables,
  groupR2ByDay,
  groupR2ByHour,
  searchD1Tables,
  searchR2Objects,
} from '../lib/cloudflareDatabase.ts';
import { r2AdminRoutes } from '../worker/src/r2-admin.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

/* 1. Admin main is short and ends with the Cloudflare Database card. */
const adminMain = read('app/moderator/index.tsx');
assert.doesNotMatch(adminMain, /LiveD1Panel|LiveR2Panel/, 'full D1/R2 panels are removed from Admin main');
assert.doesNotMatch(adminMain, /Recent reports/, 'Admin main ends after the Cloudflare Database card');
assert.match(adminMain, /Cloudflare Database/);
assert.match(adminMain, /Live D1 tables and R2 object storage/);
assert.match(adminMain, /router\.push\('\/moderator\/cloudflare-database'/);
assert.ok(adminMain.indexOf('Manage moderators') < adminMain.indexOf('Cloudflare Database'), 'Cloudflare Database card comes after Manage moderators');
assert.ok(adminMain.indexOf('Cloudflare Database') < adminMain.indexOf('Access is restricted by the Worker'), 'no sections follow the card');

/* 2. Cloudflare Database page has two big cards with live summaries. */
const cloudflare = read('app/moderator/cloudflare-database.tsx');
assert.match(cloudflare, /ModeratorHeader title="Cloudflare Database"/);
assert.match(cloudflare, /Live Esogram D1/);
assert.match(cloudflare, /R2 Object Storage/);
assert.match(cloudflare, /\/moderator\/database/);
assert.match(cloudflare, /\/moderator\/r2/);
assert.match(cloudflare, /loadD1Overview/);
assert.match(cloudflare, /loadR2Inventory/);
assert.match(cloudflare, /\$\{d1Count\.toLocaleString\(\)\} tables · \$\{formatBytes\(d1Bytes\)\}/);
assert.match(cloudflare, /\$\{r2Count\.toLocaleString\(\)\} objects · \$\{formatStorageDecimal\(r2Bytes\)\}/);

/* 3. D1 folders: 165 tables add up, empty letters are hidden, search works. */
const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const tables = Array.from({ length: 165 }, (_, index) =>
  `${letters[index % 26].toLowerCase()}_table_${String(index).padStart(3, '0')}`
);
const d1Folders = groupD1Tables(tables);
assert.equal(d1Folders.reduce((sum, folder) => sum + folder.count, 0), 165, 'D1 letter counts add to 165');
assert.equal(d1Folders.reduce((sum, folder) => sum + folder.tables.length, 0), 165);
assert.equal(new Set(d1Folders.map((folder) => folder.letter)).size, d1Folders.length, 'each letter appears once');
assert.deepEqual(d1Folders.map((folder) => folder.letter), [...d1Folders.map((folder) => folder.letter)].sort());
assert.equal(d1Folders.some((folder) => folder.count === 0), false, 'empty letters are hidden');
for (const folder of d1Folders) {
  assert.deepEqual(folder.tables, [...folder.tables].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' })));
  assert.ok(folder.tables.every((name) => name.charAt(0).toUpperCase() === folder.letter));
}
assert.equal(searchD1Tables(tables, '').length, 0, 'clearing search returns to folders');
assert.deepEqual(searchD1Tables(tables, 'TABLE_164'), ['i_table_164']);
assert.equal(searchD1Tables(tables, 'table_').length, 165, 'search covers every letter');
assert.equal(searchD1Tables(tables, 'no-such-table').length, 0);

const d1Page = read('app/moderator/database.tsx');
assert.match(d1Page, /groupD1Tables\(tables\)/);
assert.match(d1Page, /searchD1Tables\(tables, query\)/);
assert.match(d1Page, /ModeratorSearchBox/);
assert.match(d1Page, /Search tables/);
assert.match(d1Page, /\/moderator\/database-letter\?letter=/);
assert.match(d1Page, /\{folder\.letter\} · \{countLabel\(folder\.count, 'table'\)\}/);
assert.doesNotMatch(d1Page, /overview\.tables\.map/, 'D1 page does not list all tables at once');
assert.match(d1Page, /Refresh live D1 data/);
assert.match(d1Page, /label="Tables"/);
assert.match(d1Page, /label="Database size"/);
assert.match(d1Page, /label="Pages"/);
assert.match(d1Page, /label="Page size"/);

const letterPage = read('app/moderator/database-letter.tsx');
assert.match(letterPage, /ModeratorHeader/);
assert.match(letterPage, /groupD1Tables/);
assert.match(letterPage, /\/moderator\/database-table\?name=/);
assert.doesNotMatch(letterPage, /numberOfLines=\{1\} style=\{\[s\.name/, 'table names wrap instead of truncating');
const tablePage = read('app/moderator/database-table.tsx');
assert.match(tablePage, /ModeratorHeader/);
assert.match(tablePage, /\/api\/admin\/database\/tables\//);
assert.match(tablePage, /rows returned · maximum/);
assert.match(tablePage, /Credential-like columns are hidden/);

/* 4. R2 day folders: 1,808 objects add up; hour folders and search work. */
const objects = Array.from({ length: 1808 }, (_, index) => {
  const date = new Date(2026, 11, 27 - (index % 3), 10 + (index % 5), index % 60, 0);
  return {
    key: `ai-character-import/object-${String(index).padStart(4, '0')}.json`,
    size: (index + 1) * 1024,
    uploaded: date.toISOString(),
    etag: 'etag-' + index,
    contentType: 'application/json',
    storageClass: 'Standard',
  };
});
const dayFolders = groupR2ByDay(objects);
assert.equal(dayFolders.reduce((sum, day) => sum + day.count, 0), 1808, 'R2 day counts add to 1,808');
assert.equal(dayFolders.reduce((sum, day) => sum + day.objects.length, 0), 1808);
assert.deepEqual(dayFolders.map((day) => day.key), ['2026-12-27', '2026-12-26', '2026-12-25'], 'days are newest first');
assert.equal(dayFolders[0].label, '27 Dec 2026');
assert.equal(`${dayFolders[0].label} · ${countLabel(dayFolders[0].count, 'object')} · ${formatCompactBytes(dayFolders[0].size)}`, `27 Dec 2026 · ${dayFolders[0].count} objects · ${formatCompactBytes(dayFolders[0].size)}`);
assert.equal(formatDateKey('2026-12-27'), '27 Dec 2026');
assert.equal(formatHour(10), '10:00');

const newestDay = dayFolders[0];
const hourFolders = groupR2ByHour(newestDay.objects);
assert.equal(hourFolders.reduce((sum, hour) => sum + hour.count, 0), newestDay.count, 'hour counts add to their day');
assert.equal(hourFolders.reduce((sum, hour) => sum + hour.objects.length, 0), newestDay.count);
assert.deepEqual(hourFolders.map((hour) => hour.hour), [...hourFolders.map((hour) => hour.hour)].sort((a, b) => b - a), 'hours are newest first');
assert.ok(hourFolders.every((hour) => hour.count > 0 && /^\d{2}:00$/.test(hour.label)));
for (const hour of hourFolders) {
  assert.ok(hour.objects.every((object) => new Date(object.uploaded).getHours() === hour.hour));
  assert.ok(hour.objects.every((object, index, list) => index === 0 || Date.parse(list[index - 1].uploaded) >= Date.parse(object.uploaded)));
}
const newestHour = hourFolders[0];
assert.equal(
  `${newestHour.label} · ${countLabel(newestHour.count, 'object')} · ${formatCompactBytes(newestHour.size)}`,
  `${formatHour(newestHour.hour)} · ${newestHour.count} ${newestHour.count === 1 ? 'object' : 'objects'} · ${formatCompactBytes(newestHour.size)}`
);
assert.equal(searchR2Objects(objects, '').length, 0, 'clearing search returns to day folders');
assert.equal(searchR2Objects(objects, 'OBJECT-1807').length, 1);
assert.ok(searchR2Objects(objects, 'ai-character-import/').length === 1808);
assert.equal(searchR2Objects(objects, 'missing-key').length, 0);
const r2SearchMatches = searchR2Objects(objects, 'object-180');
assert.ok(r2SearchMatches.every((object, index, list) => index === 0 || Date.parse(list[index - 1].uploaded) >= Date.parse(object.uploaded)), 'search results are newest first');
assert.equal(formatBytes(1024), '1.0 KB');
assert.equal(formatStorageDecimal(2_680_000_000), '2.68 GB');

/* 5. Full R2 inventory endpoint returns all 1,808 objects for frontend caching. */
const fakeR2 = objects.map((object) => ({
  key: object.key,
  size: object.size,
  uploaded: new Date(object.uploaded),
  etag: object.etag,
  httpMetadata: { contentType: object.contentType },
  storageClass: object.storageClass,
}));
const fakeEnv = {
  FILES: {
    async list({ limit, cursor }) {
      const start = Number(cursor ?? 0);
      const end = Math.min(start + limit, fakeR2.length);
      return {
        objects: fakeR2.slice(start, end),
        truncated: end < fakeR2.length,
        cursor: end < fakeR2.length ? String(end) : undefined,
      };
    },
  },
};
const routes = r2AdminRoutes({
  requireAdmin: async () => ({ id: 'admin', is_admin: true }),
  json: (data, status = 200) => Response.json(data, { status }),
});
const fullRoute = routes.find(([method, pattern]) => method === 'GET' && pattern.test('/api/admin/storage/r2/objects'));
const fullResponse = await fullRoute[2](new Request('https://example.test/api/admin/storage/r2/objects?full=1'), fakeEnv, {});
const fullBody = await fullResponse.json();
assert.equal(fullResponse.status, 200);
assert.equal(fullBody.objects.length, 1808);
assert.equal(fullBody.objectCount, 1808);
assert.equal(fullBody.complete, true);
assert.equal(fullBody.readOnly, true);
assert.equal(groupR2ByDay(fullBody.objects).reduce((sum, day) => sum + day.count, 0), 1808);
const pagedResponse = await fullRoute[2](new Request('https://example.test/api/admin/storage/r2/objects'), fakeEnv, {});
const pagedBody = await pagedResponse.json();
assert.equal(pagedBody.objects.length, 40, 'existing paged endpoint is unchanged');

/* 6. Screen wiring: cached full list, day/hour/object pages, searches and back stack. */
const cache = read('lib/cloudflareDatabaseCache.ts');
assert.match(cache, /\/api\/admin\/storage\/r2\/objects\?full=1/);
assert.match(cache, /if \(!force && r2Cache\) return r2Cache/);
assert.match(cache, /if \(!force && d1Cache\) return d1Cache/);

const r2Page = read('app/moderator/r2.tsx');
assert.match(r2Page, /ModeratorHeader title="R2 Object Storage"/);
assert.match(r2Page, /groupR2ByDay\(objects\)/);
assert.match(r2Page, /searchR2Objects\(objects, query\)/);
assert.match(r2Page, /Search objects by key/);
assert.match(r2Page, /\/moderator\/r2-day\?date=/);
assert.match(r2Page, /STORAGE USAGE/);
assert.match(r2Page, /Refresh R2 storage/);
assert.match(r2Page, /\{day\.label\} · \{countLabel\(day\.count, 'object'\)\} · \{formatCompactBytes\(day\.size\)\}/);
assert.match(r2Page, /numberOfLines=\{2\}/, 'object card keeps the existing two-line key design');

const dayPage = read('app/moderator/r2-day.tsx');
assert.match(dayPage, /ModeratorHeader/);
assert.match(dayPage, /groupR2ByHour/);
assert.match(dayPage, /\/moderator\/r2-hour\?date=/);
assert.match(dayPage, /\{hour\.label\} · \{countLabel\(hour\.count, 'object'\)\} · \{formatCompactBytes\(hour\.size\)\}/);

const hourPage = read('app/moderator/r2-hour.tsx');
assert.match(hourPage, /ModeratorHeader/);
assert.match(hourPage, /groupR2ByHour/);
assert.match(hourPage, /formatDateKey\(dateKey\).*formatHour\(hour\)/);
assert.match(hourPage, /folder\.objects\.map/);
assert.match(hourPage, /numberOfLines=\{2\}/);

/* 7. Back navigation: separate pushed routes plus shared header fallback. */
const header = read('components/ModeratorHeader.tsx');
assert.match(header, /if \(router\.canGoBack\(\)\) router\.back\(\)/);
assert.match(header, /router\.replace\(fallback/);
for (const [file, source, fallback] of [
  ['cloudflare-database.tsx', cloudflare, 'ModeratorHeader title="Cloudflare Database"'],
  ['database.tsx', d1Page, 'fallback="/moderator/cloudflare-database"'],
  ['database-letter.tsx', letterPage, 'fallback="/moderator/database"'],
  ['database-table.tsx', tablePage, 'fallback="/moderator/database"'],
  ['r2.tsx', r2Page, 'fallback="/moderator/cloudflare-database"'],
  ['r2-day.tsx', dayPage, 'fallback="/moderator/r2"'],
  ['r2-hour.tsx', hourPage, 'fallback="/moderator/r2"'],
]) {
  assert.match(source, new RegExp(fallback.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), `${file} has its parent fallback`);
}

console.log('Cloudflare Database checks passed: admin short, D1 165, R2 1808, table/hour drill-down, searches, back stack');
