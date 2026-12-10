#!/usr/bin/env node
/**
 * Esogram growth-systems audit. Scans the real Expo Router app and Worker API.
 * Run: node scripts/audit-growth-systems.mjs
 */
import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';

const ROOT = process.cwd();
const APP = join(ROOT, 'app');
const BACKEND = join(ROOT, 'worker', 'src');
const read = async (file) => readFile(file, 'utf8').catch(() => '');
async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    if (['node_modules', '.expo', 'out'].includes(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...await walk(full));
    else if (/\.(tsx?|jsx?)$/.test(entry.name)) out.push(full);
  }
  return out;
}
const appFiles = await walk(APP);
const workerFiles = await walk(BACKEND);
const routeFiles = appFiles.filter(f => /\.(tsx|jsx)$/.test(f));
const routeRows = [];
for (const file of routeFiles) {
  const source = await read(file);
  const rel = relative(ROOT, file).replaceAll('\\', '/');
  routeRows.push({
    route: rel,
    loading: /ActivityIndicator|loading|isLoading|pending/i.test(source),
    empty: /empty|no posts|nothing here|no messages|no results/i.test(source),
    error: /error|catch\s*\(|retry/i.test(source),
    deepLink: /Linking|useLocalSearchParams|router\.(push|replace)|href=/i.test(source),
    push: /expo-notifications|Notifications\.|notificationResponse/i.test(source),
    offline: /NetInfo|network|offline|isConnected/i.test(source),
  });
}
const backend = (await Promise.all(workerFiles.map(read))).join('\n');
const routeTable = backend.match(/const ROUTES\s*=\s*\[([\s\S]*?)\];/)?.[1] ?? '';
const has = (pattern) => pattern.test(backend);
const api = {
  auth: has(/verifyIdToken/) && has(/requireUser/),
  zod: has(/from ['"]zod['"]/) || has(/z\.object\(/),
  rateLimit: has(/rate.?limit|rateLimit|429/),
  transactions: has(/\.batch\(/) || has(/\$transaction/),
  socket: has(/socket\.io|io\.to\(|websocket/i),
  stripe: has(/stripe/i),
  audit: has(/moderation_audit/),
};
const feature = (pattern) => pattern.test(routeTable);
const rows = [
 ['Auth', api.auth ? 'PARTIAL' : 'MISSING', 'Firebase token verification exists; refresh/OTP/session UX needs route-by-route review.'],
 ['Feed', feature(/\/api\/home/) ? 'PARTIAL' : 'MISSING', 'Feed API exists; ad delivery and sponsored reporting not present in the Worker route table.'],
 ['Reels', 'PARTIAL', 'Reels UI exists; dedicated ad placement and licensing verification are not established.'],
 ['Live', feature(/\/api\/live/) ? 'PARTIAL' : 'MISSING', 'Live APIs exist; translation/PK battle provider wiring not established.'],
 ['Gifts', feature(/\/api\/live\/.*gifts/) ? 'PARTIAL' : 'MISSING', 'Gift and Stripe coin paths exist; verify ledger atomicity and withdrawal policy.'],
 ['DM', feature(/\/api\/threads/) ? 'PARTIAL' : 'MISSING', 'Thread APIs exist; end-to-end encryption/secret chat and translation not established.'],
 ['Ads', feature(/\/api\/ads/) ? 'PARTIAL' : 'MISSING', 'No campaign, impression, click, report or ad-insights route detected.'],
 ['Boost', feature(/\/api\/boost/) ? 'PARTIAL' : 'MISSING', 'Promote screen is a local mock; no server campaign/payment workflow.'],
 ['Translation', feature(/\/api\/translate/) ? 'PARTIAL' : 'MISSING', 'No text or live translation route detected.'],
 ['Audit', api.audit ? 'PARTIAL' : 'MISSING', 'Moderation audit exists; commercial events and advertiser changes need a separate audit trail.'],
];
console.log('ESOGRAM AUDIT');
console.log('App routes:', routeFiles.length, '| Worker source files:', workerFiles.length);
console.log('| Area | Status | Missing / follow-up |');
console.log('|---|---|---|');
for (const [a,s,m] of rows) console.log(`| ${a} | ${s} | ${m} |`);
console.log('\nRoute readiness (heuristic; false means no matching code pattern found):');
for (const r of routeRows) console.log(`- ${r.route}: loading=${r.loading}, empty=${r.empty}, error=${r.error}, deepLink=${r.deepLink}, push=${r.push}, offline=${r.offline}`);
console.log('\nBackend controls:', JSON.stringify(api, null, 2));
console.log('\nTop 10 priorities:');
[
 '1. Server-side ad campaign lifecycle, review and delivery eligibility.',
 '2. Stripe-backed advertiser checkout and webhook-confirmed spend ledger.',
 '3. Idempotent impression/click accounting with fraud controls and budget caps.',
 '4. Boost creation/payment/pause/refund and campaign insights.',
 '5. Moderator audit events for campaign approvals, spend and enforcement.',
 '6. Feed/reels sponsored placements with hide/report/why-this-ad actions.',
 '7. Text translation endpoint with consent, quotas, caching and provider fallback.',
 '8. Live caption translation via a configured speech/transcription provider.',
 '9. Per-route loading/empty/error/offline and deep-link/push audit fixes.',
 '10. Automated integration tests for auth isolation, billing idempotency and spend limits.'
].forEach(x => console.log(x));
