import assert from 'node:assert/strict';
import test from 'node:test';
import { verifySeoDeployment } from './check-seo-deployment.mjs';

const urls = {
  '/': 'https://esogram.com/',
  '/about': 'https://esogram.com/about',
  '/privacy-policy': 'https://esogram.com/privacy-policy',
  '/terms-of-service': 'https://esogram.com/terms-of-service',
  '/help': 'https://esogram.com/help',
  '/help/guidelines': 'https://esogram.com/help/guidelines',
  '/help/terms': 'https://esogram.com/help/terms',
  '/account/suspended': 'https://esogram.com/account/suspended',
  '/account/restricted': 'https://esogram.com/account/restricted',
  '/account/deleted': 'https://esogram.com/account/deleted',
  '/account/deactivated': 'https://esogram.com/account/deactivated',
  '/account/disabled': 'https://esogram.com/account/disabled',
};
const response = (body, type = 'text/html; charset=utf-8', status = 200) =>
  new Response(body, { status, headers: { 'content-type': type } });
const html = (url) => '<html><head><title>Esogram</title><meta name="robots" content="index,follow,max-image-preview:large" /><link rel="canonical" href="' + url + '" /></head></html>';
const sitemap = '<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
  Object.values(urls).map(url => '<url><loc>' + url + '</loc></url>').join('') + '</urlset>';
const robots = 'User-agent: *\nAllow: /\n\nSitemap: https://esogram.com/sitemap.xml\n';
function makeFetch(overrides = {}) {
  return async (url) => {
    const path = new URL(url).pathname;
    if (overrides[path]) return overrides[path]();
    if (path === '/robots.txt') return response(robots, 'text/plain');
    if (path === '/sitemap.xml') return response(sitemap, 'application/xml');
    return response(html(urls[path] || urls['/']));
  };
}

test('accepts all public SEO endpoints', async () => {
  const result = await verifySeoDeployment('https://esogram.com', { fetchImpl: makeFetch() });
  assert.deepEqual(result, { host: 'https://esogram.com', pages: 12, sitemap: true, robots: true });
});

test('rejects a missing sitemap', async () => {
  await assert.rejects(verifySeoDeployment('https://esogram.com', {
    fetchImpl: makeFetch({ '/sitemap.xml': () => response('missing', 'text/html', 404) }),
  }), /HTTP 404/);
});

test('rejects missing canonical metadata', async () => {
  await assert.rejects(verifySeoDeployment('https://esogram.com', {
    fetchImpl: makeFetch({ '/about': () => response(html('https://wrong.example/about')) }),
  }), /incorrect canonical/);
});

test('rejects robots without sitemap declaration', async () => {
  await assert.rejects(verifySeoDeployment('https://esogram.com', {
    fetchImpl: makeFetch({ '/robots.txt': () => response('User-agent: *\nAllow: /', 'text/plain') }),
  }), /missing crawler rules/);
});

test('rejects a sitemap missing a public page', async () => {
  await assert.rejects(verifySeoDeployment('https://esogram.com', {
    fetchImpl: makeFetch({ '/sitemap.xml': () => response('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://esogram.com/</loc></url></urlset>', 'application/xml') }),
  }), /missing https:\/\/esogram.com\/about/);
});
