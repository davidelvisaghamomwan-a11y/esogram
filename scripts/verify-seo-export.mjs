import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const output = join(process.cwd(), 'dist');
const read = (path) => readFileSync(join(output, path), 'utf8');
const fail = (message) => { console.error('SEO export verification failed: ' + message); process.exit(1); };
const findPage = (route) => {
  const candidates = route === '/' ? ['index.html'] : [route.slice(1) + '.html', join(route.slice(1), 'index.html')];
  const path = candidates.find((candidate) => existsSync(join(output, candidate)));
  if (!path) fail('Missing statically generated HTML for ' + route);
  return { path, html: read(path) };
};
const requireMatch = (html, pattern, label) => { if (!pattern.test(html)) fail('Missing ' + label); };

const home = findPage('/').html;
requireMatch(home, /<title>Esogram/, 'homepage title');
requireMatch(home, /<meta name="description" content="Esogram is a social networking app/, 'homepage description');
requireMatch(home, /<link rel="canonical" href="https:\/\/esogram\.com\/"/, 'homepage canonical');
requireMatch(home, /property="og:title"/, 'Open Graph title');
requireMatch(home, /property="og:description"/, 'Open Graph description');
requireMatch(home, /property="og:url" content="https:\/\/esogram\.com\/"/, 'Open Graph URL');
requireMatch(home, /name="twitter:card"/, 'Twitter card');
requireMatch(home, /name="robots" content="index,follow/, 'robots metadata');
const match = home.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
if (!match) fail('homepage JSON-LD structured data');
try { JSON.parse(match[1]); } catch { fail('homepage JSON-LD is invalid JSON'); }

const about = findPage('/about').html;
requireMatch(about, /<title>About Esogram/, 'About page title');
requireMatch(about, /<link rel="canonical" href="https:\/\/esogram\.com\/about"/, 'About canonical');
requireMatch(about, /Meet Esogram/, 'server-rendered About content');
requireMatch(about, /property="og:url" content="https:\/\/esogram\.com\/about"/, 'About Open Graph URL');

const privacy = findPage('/privacy-policy').html;
requireMatch(privacy, /<title>Esogram Privacy Policy<\/title>/, 'Privacy Policy title');
requireMatch(privacy, /<link rel="canonical" href="https:\/\/esogram\.com\/privacy-policy"/, 'Privacy Policy canonical');
requireMatch(privacy, /This Privacy Policy explains how Esogram/, 'server-rendered Privacy Policy content');
requireMatch(privacy, /property="og:url" content="https:\/\/esogram\.com\/privacy-policy"/, 'Privacy Policy Open Graph URL');

if (!read('robots.txt').includes('Sitemap: https://esogram.com/sitemap.xml')) fail('robots.txt sitemap declaration');
const sitemap = read('sitemap.xml');
for (const url of ['https://esogram.com/', 'https://esogram.com/about', 'https://esogram.com/privacy-policy']) {
  if (!sitemap.includes('<loc>' + url + '</loc>')) fail('sitemap missing ' + url);
}
console.log('SEO export verification passed: homepage, About, Privacy Policy, canonical URLs, social metadata, JSON-LD, robots.txt and sitemap.xml.');

if (!/^\\s*<\\?xml version="1\\.0" encoding="UTF-8"\\?>/i.test(sitemap)) fail('sitemap XML declaration');
if (!/^\s*<\?xml version="1\.0" encoding="UTF-8"\?>/i.test(sitemap)) fail('sitemap XML declaration');
if (!/<urlset\s+xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">[\s\S]*<\/urlset>\s*$/.test(sitemap)) fail('sitemap XML root or namespace');
const entries = [...sitemap.matchAll(/<url>([\s\S]*?)<\/url>/g)].map(([, entry]) => {
  const loc = entry.match(/<loc>([^<]+)<\/loc>/)?.[1];
  const lastmod = entry.match(/<lastmod>([^<]+)<\/lastmod>/)?.[1];
  if (!loc) fail('sitemap entry without loc');
  if (!lastmod || !/^\d{4}-\d{2}-\d{2}$/.test(lastmod) || Number.isNaN(Date.parse(lastmod))) {
    fail('sitemap entry has missing or invalid lastmod: ' + loc);
  }
  const parsed = new URL(loc);
  if (parsed.protocol !== 'https:' || parsed.hostname !== 'esogram.com' || parsed.search || parsed.hash) {
    fail('sitemap URL must be a clean canonical HTTPS URL on esogram.com: ' + loc);
  }
  return loc;
});
const expectedUrls = [
  'https://esogram.com/',
  'https://esogram.com/about',
  'https://esogram.com/privacy-policy',
];
if (entries.length !== expectedUrls.length) fail('sitemap contains unexpected or missing public URLs');
if (new Set(entries).size !== entries.length) fail('sitemap contains duplicate URLs');
for (const url of expectedUrls) if (!entries.includes(url)) fail('sitemap missing ' + url);
if (/^\s*Disallow:\s*\//im.test(read('robots.txt'))) fail('robots.txt blocks the entire site');
console.log('SEO sitemap verification passed: valid XML namespace, absolute canonical HTTPS URLs, unique entries and lastmod dates.');
