import { ScrollViewStyleReset } from 'expo-router/html';
import type { ReactNode } from 'react';

const description =
  'Esogram is an independent social networking platform created by David Elvis Aghamomwan. Share photos and videos, publish Stories and Reels, discover creators, and connect through messages and live experiences.';

const structuredData = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': 'https://esogram.com/#organization',
      name: 'Esogram',
      url: 'https://esogram.com/',
      description,
      logo: 'https://esogram.com/favicon.ico',
    },
    {
      '@type': 'WebSite',
      '@id': 'https://esogram.com/#website',
      url: 'https://esogram.com/',
      name: 'Esogram',
      description,
      publisher: { '@id': 'https://esogram.com/#organization' },
      inLanguage: 'en',
    },
    {
      '@type': 'SoftwareApplication',
      '@id': 'https://esogram.com/#application',
      name: 'Esogram',
      url: 'https://esogram.com/',
      applicationCategory: 'SocialNetworkingApplication',
      operatingSystem: 'Android, iOS',
      description,
      creator: {
        '@type': 'Person',
        name: 'David Elvis Aghamomwan',
        jobTitle: 'Owner of Esogram',
        worksFor: { '@id': 'https://esogram.com/#organization' },
      },
    },
  ],
};

export default function Root({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="description" content={description} />
        <meta name="author" content="David Elvis Aghamomwan" />
        <meta name="application-name" content="Esogram" />
        <meta name="theme-color" content="#09090f" />
        <meta name="robots" content="index,follow,max-image-preview:large" />
        <link rel="canonical" href="https://esogram.com/" />
        <title>Esogram Social Network | Photos, Stories, Reels &amp; Community</title>
        <link rel="icon" href="/favicon.ico" />
        <meta property="og:type" content="website" />
        <meta property="og:site_name" content="Esogram" />
        <meta property="og:url" content="https://esogram.com/" />
        <meta property="og:title" content="Esogram Social Network | Photos, Stories, Reels &amp; Community" />
        <meta property="og:description" content={description} />
        <meta name="twitter:card" content="summary" />
        <meta name="twitter:title" content="Esogram Social Network | Photos, Stories, Reels &amp; Community" />
        <meta name="twitter:description" content={description} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }} />
      </head>
      <body>
        <ScrollViewStyleReset />
        <noscript>
          <main>
            <h1>Esogram — a social network for sharing moments and connecting.</h1>
            <p>
              Esogram is an independent social networking platform created by David Elvis Aghamomwan.
              Share photos and videos, publish Stories and Reels, discover creators, and connect
              through direct messages and live experiences.
            </p>
            <nav aria-label="Public information">
              <a href="/about">About Esogram</a>
              <a href="/help">Help centre</a>
              <a href="/privacy-policy">Privacy policy</a>
              <a href="/terms-of-service">Terms of service</a>
            </nav>
          </main>
        </noscript>
        {children}
      </body>
    </html>
  );
}
