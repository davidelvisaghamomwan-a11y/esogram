import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const output = join(process.cwd(), 'dist');
const candidates = ['about.html', join('about', 'index.html')];
const page = candidates.find((candidate) => existsSync(join(output, candidate)));
if (!page) throw new Error('Static export did not generate the public About page.');

const file = join(output, page);
let html = readFileSync(file, 'utf8');
const metadata = {
  title: 'About Esogram — Social Photos, Videos, Stories &amp; Reels',
  description: 'Learn about Esogram, the social networking app for sharing photos, videos, Stories and Reels, discovering creators and connecting through messages.',
  canonical: 'https://esogram.com/about',
};
const setTag = (pattern, replacement) => {
  if (pattern.test(html)) html = html.replace(pattern, replacement);
  else html = html.replace('</head>', `  ${replacement}\n</head>`);
};

html = html.replace(/<title>[\\s\\S]*?<\\/title>/i, `<title>${metadata.title}</title>`);
setTag(/<meta\\s+name=[\"']description[\"'][^>]*>/i, `<meta name="description" content="${metadata.description}" />`);
setTag(/<link\\s+rel=[\"']canonical[\"'][^>]*>/i, `<link rel="canonical" href="${metadata.canonical}" />`);
setTag(/<meta\\s+property=[\"']og:type[\"'][^>]*>/i, '<meta property="og:type" content="website" />');
setTag(/<meta\\s+property=[\"']og:site_name[\"'][^>]*>/i, '<meta property="og:site_name" content="Esogram" />');
setTag(/<meta\\s+property=[\"']og:url[\"'][^>]*>/i, `<meta property="og:url" content="${metadata.canonical}" />`);
setTag(/<meta\\s+property=[\"']og:title[\"'][^>]*>/i, `<meta property="og:title" content="${metadata.title}" />`);
setTag(/<meta\\s+property=[\"']og:description[\"'][^>]*>/i, `<meta property="og:description" content="${metadata.description}" />`);
setTag(/<meta\\s+name=[\"']twitter:card[\"'][^>]*>/i, '<meta name="twitter:card" content="summary" />');
setTag(/<meta\\s+name=[\"']twitter:title[\"'][^>]*>/i, `<meta name="twitter:title" content="${metadata.title}" />`);
setTag(/<meta\\s+name=[\"']twitter:description[\"'][^>]*>/i, `<meta name="twitter:description" content="${metadata.description}" />`);
writeFileSync(file, html);
console.log(`Injected route-specific SEO metadata into dist/${page}.`);
