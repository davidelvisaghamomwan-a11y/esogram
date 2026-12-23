/** Verify public SEO endpoints after the production deployment. */
export async function verifySeoDeployment(host, options = {}) {
  const fetchImpl = options.fetchImpl ?? fetch;
  const request = async (path) => {
    const response = await fetchImpl(new URL(path, host), { redirect: 'follow', signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error(host + path + ' returned HTTP ' + response.status);
    return response;
  };

  const publicRoutes = ['/', '/about', '/terms-of-service', '/privacy-policy', '/help', '/help/guidelines', '/help/terms', '/account/suspended', '/account/restricted', '/account/deleted', '/account/deactivated', '/account/disabled'];
  const [pages, robots, sitemap] = await Promise.all([
    Promise.all(publicRoutes.map((route) => request(route))),
    request('/robots.txt'),
    request('/sitemap.xml'),
  ]);
  const html = async (response, route, canonical) => {
    const type = response.headers.get('content-type') || '';
    if (!type.includes('text/html')) throw new Error(host + route + ' did not return HTML (' + type + ')');
    const body = await response.text();
    if (!body.includes('<meta name="robots" content="index,follow')) throw new Error(host + route + ' is missing indexable robots metadata');
    if (!body.includes('<link rel="canonical" href="' + canonical + '"')) throw new Error(host + route + ' has an incorrect canonical URL');
    if (!body.includes('<title>')) throw new Error(host + route + ' is missing a title');
    return body;
  };

  await Promise.all(publicRoutes.map((route, index) =>
    html(pages[index], route, 'https://esogram.com' + route)
  ));

  const robotsBody = await robots.text();
  if (!(robots.headers.get('content-type') || '').includes('text/plain')) throw new Error(host + '/robots.txt is not text/plain');
  if (!robotsBody.includes('User-agent: *') || !robotsBody.includes('Sitemap: https://esogram.com/sitemap.xml')) {
    throw new Error(host + '/robots.txt is missing crawler rules or the canonical sitemap declaration');
  }

  const sitemapType = sitemap.headers.get('content-type') || '';
  if (!/(xml|text\/plain)/i.test(sitemapType)) throw new Error(host + '/sitemap.xml has unexpected content type: ' + sitemapType);
  const xml = await sitemap.text();
  if (!/<urlset\s+xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">[\s\S]*<\/urlset>/.test(xml)) {
    throw new Error(host + '/sitemap.xml is not a valid sitemap urlset');
  }
  for (const url of publicRoutes.map((route) => 'https://esogram.com' + route)) {
    if (!xml.includes('<loc>' + url + '</loc>')) throw new Error(host + '/sitemap.xml is missing ' + url);
  }
  return { host, pages: publicRoutes.length, sitemap: true, robots: true };
}
