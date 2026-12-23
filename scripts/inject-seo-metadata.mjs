import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const output = join(process.cwd(), 'dist');
const pages = [
  {
    route: '/about',
    candidates: ['about.html', join('about', 'index.html')],
    title: 'About Esogram — Social Photos, Videos, Stories &amp; Reels',
    description: 'Learn about Esogram, the social networking app for sharing photos, videos, Stories and Reels, discovering creators and connecting through messages.',
  },
  {
    route: '/terms-of-service',
    candidates: ['terms-of-service.html', join('terms-of-service', 'index.html')],
    title: 'Terms of Service — Esogram',
    description: 'Read the Esogram Terms of Service covering accounts, content, safety, moderation, advertising, privacy and your rights.',
  },
  {
    route: '/privacy-policy',
    candidates: ['privacy-policy.html', join('privacy-policy', 'index.html')],
    title: 'Esogram Privacy Policy',
    description: 'Read the Esogram Privacy Policy to learn how account information, content, messages, device data and advertising choices are handled.',
  },
  {
    route: '/delete-account',
    candidates: ['delete-account.html', join('delete-account', 'index.html')],
    title: 'Delete Your Esogram Account and Data',
    description: 'Request deletion of your Esogram account and associated personal data, even if you cannot sign in to the app.',
  },
  {
    route: '/help',
    candidates: ['help.html', join('help', 'index.html')],
    title: 'Help Center — Esogram',
    description: 'Find answers about your Esogram account, safety, reports, account status, suspensions, restrictions, deletions and disabled accounts.',
  },
  {
    route: '/help/guidelines',
    candidates: [join('help', 'guidelines.html'), join('help', 'guidelines', 'index.html')],
    title: 'Community Guidelines — Esogram',
    description: 'Read the Esogram Community Guidelines on staying real, keeping people safe, respecting every person, protecting minors, copyright, spam and enforcement.',
  },
  {
    route: '/help/terms',
    candidates: [join('help', 'terms.html'), join('help', 'terms', 'index.html')],
    title: 'Terms of Use — Esogram',
    description: 'Read the Esogram Terms of Use for accounts, posting, moderation, appeals, privacy and ending your use of the service.',
  },
  {
    route: '/account/suspended',
    candidates: [join('account', 'suspended.html'), join('account', 'suspended', 'index.html')],
    title: 'Suspended Account — Esogram',
    description: 'See why an Esogram account is suspended, when it restores, the appeal deadline and how to request a review.',
  },
  {
    route: '/account/restricted',
    candidates: [join('account', 'restricted.html'), join('account', 'restricted', 'index.html')],
    title: 'Restricted Account — Esogram',
    description: 'See why an Esogram account is restricted, which actions are blocked and when the restriction ends.',
  },
  {
    route: '/account/deleted',
    candidates: [join('account', 'deleted.html'), join('account', 'deleted', 'index.html')],
    title: 'Deleted Account — Esogram',
    description: 'Learn about the Esogram account deletion window, how to cancel deletion, download your data or create a new account.',
  },
  {
    route: '/account/deactivated',
    candidates: [join('account', 'deactivated.html'), join('account', 'deactivated', 'index.html')],
    title: 'Deactivated Account — Esogram',
    description: 'Learn how to reactivate a deactivated Esogram account, download your data or create a new account.',
  },
  {
    route: '/account/disabled',
    candidates: [join('account', 'disabled.html'), join('account', 'disabled', 'index.html')],
    title: 'Disabled Account — Esogram',
    description: 'See why an Esogram account is disabled, the restriction type and end date, and how to submit an appeal.',
  },
];

for (const metadata of pages) {
  const page = metadata.candidates.find((candidate) => existsSync(join(output, candidate)));
  if (!page) throw new Error('Static export did not generate the public ' + metadata.route + ' page.');

  const file = join(output, page);
  let html = readFileSync(file, 'utf8');
  const setTag = (pattern, replacement) => {
    if (pattern.test(html)) html = html.replace(pattern, replacement);
    else html = html.replace('</head>', '  ' + replacement + '\n</head>');
  };

  html = html.replace(/<title>[\s\S]*?<\/title>/i, '<title>' + metadata.title + '</title>');
  setTag(/<meta\s+name=["']description["'][^>]*>/i, '<meta name="description" content="' + metadata.description + '" />');
  setTag(/<meta\s+name=["']robots["'][^>]*>/i, '<meta name="robots" content="index,follow,max-image-preview:large" />');
  setTag(/<link\s+rel=["']canonical["'][^>]*>/i, '<link rel="canonical" href="https://esogram.com' + metadata.route + '" />');
  setTag(/<meta\s+property=["']og:type["'][^>]*>/i, '<meta property="og:type" content="website" />');
  setTag(/<meta\s+property=["']og:site_name["'][^>]*>/i, '<meta property="og:site_name" content="Esogram" />');
  setTag(/<meta\s+property=["']og:url["'][^>]*>/i, '<meta property="og:url" content="https://esogram.com' + metadata.route + '" />');
  setTag(/<meta\s+property=["']og:title["'][^>]*>/i, '<meta property="og:title" content="' + metadata.title + '" />');
  setTag(/<meta\s+property=["']og:description["'][^>]*>/i, '<meta property="og:description" content="' + metadata.description + '" />');
  setTag(/<meta\s+name=["']twitter:card["'][^>]*>/i, '<meta name="twitter:card" content="summary" />');
  setTag(/<meta\s+name=["']twitter:title["'][^>]*>/i, '<meta name="twitter:title" content="' + metadata.title + '" />');
  setTag(/<meta\s+name=["']twitter:description["'][^>]*>/i, '<meta name="twitter:description" content="' + metadata.description + '" />');
  writeFileSync(file, html);
  console.log('Injected route-specific SEO metadata into dist/' + page + '.');
}
