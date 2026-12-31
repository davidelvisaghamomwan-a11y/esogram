import test from 'node:test';
import assert from 'node:assert/strict';
import { platformAdConfigRoutes, readPlatformAdConfig } from '../worker/src/ad-config.js';

let saved = null;
const auditRows = [];
const env = {
  DB: {
    prepare(sql) {
      let args = [];
      return {
        bind(...values) { args = values; return this; },
        async run() {
          if (sql.includes('INSERT INTO platform_ad_config')) {
            saved = { config_json: args[0] };
          } else if (sql.includes('INSERT INTO growth_audit')) {
            auditRows.push(args);
          }
          return { success: true };
        },
        async first() {
          return sql.includes('SELECT config_json') ? saved : null;
        },
      };
    },
  },
};
class HttpError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
const json = (body, status = 200) => ({ body, status });
const routes = platformAdConfigRoutes({
  requireAdmin: async () => ({ id: 'admin-1' }),
  json,
  HttpError,
});
const get = routes.find(([method]) => method === 'GET')[2];
const patch = routes.find(([method]) => method === 'PATCH')[2];

test('global ad config starts from safe defaults', async () => {
  saved = null;
  const config = await readPlatformAdConfig(env);
  assert.equal(config.homeFeedEnabled, true);
  assert.equal(config.reelsEnabled, true);
  assert.equal(config.feedEvery, 5);
  assert.equal(config.reelsEvery, 8);
  assert.equal(config.rewardedEnabled, false);
});

test('admin can persist bounded placement settings', async () => {
  const response = await patch(new Request('https://worker.test/api/admin/ads/config', {
    method: 'PATCH',
    body: JSON.stringify({ homeFeedEnabled: false, reelsEnabled: true, feedEvery: 6, reelsEvery: 10, dailyRewardLimit: 4 }),
  }), env);
  assert.equal(response.status, 200);
  assert.equal(response.body.config.homeFeedEnabled, false);
  assert.equal(response.body.config.feedEvery, 6);
  assert.equal(response.body.config.reelsEvery, 10);
  assert.equal(auditRows.length, 1);
  const loaded = await get(new Request('https://worker.test/api/admin/ads/config'), env);
  assert.equal(loaded.body.config.dailyRewardLimit, 4);
});

test('invalid frequencies and attempts to enable unverified rewards are rejected', async () => {
  await assert.rejects(
    patch(new Request('https://worker.test/api/admin/ads/config', {
      method: 'PATCH', body: JSON.stringify({ feedEvery: 1 }),
    }), env),
    (error) => error instanceof HttpError && error.status === 400,
  );
  await assert.rejects(
    patch(new Request('https://worker.test/api/admin/ads/config', {
      method: 'PATCH', body: JSON.stringify({ rewardedEnabled: true }),
    }), env),
    (error) => error instanceof HttpError && error.status === 409,
  );
});
