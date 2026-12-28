import assert from 'node:assert/strict';
import { brightDataInstagramPage } from '../worker/src/brightdata-instagram.js';

const originalFetch = globalThis.fetch;
const calls = [];
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(String(input));
  calls.push({ url, init });
  assert.equal(init.headers.authorization, 'Bearer test-brightdata-key');
  if (url.pathname.endsWith('/scrape') && url.searchParams.get('dataset_id') === 'gd_l1vikfch901nx3by4') {
    return Response.json([{
      username: 'sample_public', full_name: 'Sample Public', biography: 'Public profile',
      profile_pic_url: 'https://cdn.test/avatar.jpg', followers: 321, following: 12, is_verified: true,
    }]);
  }
  if (url.pathname.endsWith('/scrape') && url.searchParams.get('dataset_id') === 'gd_lk5ns7kz21pck8jpis') {
    assert.equal(url.searchParams.get('type'), 'discover_new');
    assert.equal(url.searchParams.get('discover_by'), 'url');
    const body = JSON.parse(init.body);
    assert.equal(body.input[0].url, 'https://www.instagram.com/sample_public/');
    return Response.json({
      snapshot_id: 's_test_brightdata',
      message: 'collection started',
    }, { status: 202 });
  }
  if (url.pathname.endsWith('/progress/s_test_brightdata')) {
    return Response.json({ status: 'ready' });
  }
  if (url.pathname.endsWith('/snapshot/s_test_brightdata')) {
    return Response.json([
      {
        id: 'post-1', url: 'https://www.instagram.com/p/PHOTO1/',
        description: 'A carousel', date_posted: '2026-12-20T10:00:00.000Z',
        photos: ['https://cdn.test/one.jpg', 'https://cdn.test/two.jpg'],
      },
      {
        id: 'reel-1', url: 'https://www.instagram.com/reel/REEL1/',
        description: 'A reel', date_posted: '2026-12-21T10:00:00.000Z',
        videos: ['https://cdn.test/reel.mp4'], photos: ['https://cdn.test/poster.jpg'],
      },
    ]);
  }
  throw new Error(`Unexpected Bright Data request: ${url}`);
};

try {
  const result = await brightDataInstagramPage({ BRIGHTDATA_API_KEY: 'test-brightdata-key' }, 'sample_public');
  assert.equal(result.provider, 'brightdata');
  assert.equal(result.profile.username, 'sample_public');
  assert.equal(result.profile.profile_pic_url, 'https://cdn.test/avatar.jpg');
  assert.equal(result.mediaItems.length, 2);
  assert.equal(result.mediaItems[0].shortCode, 'PHOTO1');
  assert.equal(result.mediaItems[0].images.length, 2);
  assert.equal(result.mediaItems[0].productType, 'carousel_container');
  assert.equal(result.mediaItems[1].shortCode, 'REEL1');
  assert.equal(result.mediaItems[1].videoUrl, 'https://cdn.test/reel.mp4');
  assert.equal(result.mediaItems[1].productType, 'clips');
  assert.ok(calls.some(call => call.url.pathname.endsWith('/progress/s_test_brightdata')));
  assert.ok(calls.some(call => call.url.pathname.endsWith('/snapshot/s_test_brightdata')));
  console.log('Bright Data Instagram profile, carousel, Reel and async snapshot tests passed.');
} finally {
  globalThis.fetch = originalFetch;
}
