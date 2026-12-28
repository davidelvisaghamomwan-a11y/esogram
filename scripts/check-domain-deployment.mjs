/** Verify the deployed site, Android association and API on one public host. */
export async function verifyDomainDeployment(host, expectedLinks, options = {}) {
  const fetchImpl = options.fetchImpl ?? fetch;
  const wait = options.wait ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const attempts = options.attempts ?? 12;
  const delayMs = options.delayMs ?? 5000;
  const onRetry = options.onRetry ?? ((message) => console.warn(message));

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const request = async (path) => {
        try {
          return await fetchImpl(host + path, { signal: AbortSignal.timeout(10000) });
        } catch (error) {
          throw new Error(host + path + ': ' + error.message);
        }
      };
      const [page, association, health] = await Promise.all([
        request('/'),
        request('/.well-known/assetlinks.json'),
        request('/api/health'),
      ]);
      if (!page.ok || !(page.headers.get('content-type') || '').includes('text/html')) {
        throw new Error(`${host} did not serve the website (${page.status})`);
      }
      if (!association.ok || JSON.stringify(await association.json()) !== JSON.stringify(expectedLinks)) {
        throw new Error(`${host} did not serve the expected Android App Links association (${association.status})`);
      }
      if (!health.ok || (await health.json()).service !== 'esogram-api') {
        throw new Error(`${host}/api/health did not reach the Esogram API (${health.status})`);
      }
      return;
    } catch (error) {
      if (attempt === attempts) throw error;
      onRetry(`Domain verification attempt ${attempt}/${attempts} failed: ${error.message}; retrying in ${delayMs}ms.`);
      await wait(delayMs);
    }
  }
}

// The API hostname serves JSON, not the web app or Android asset links.
export async function verifySupportDeployment(origin, fetchImpl = fetch) {
  const get = (path, init) => fetchImpl(origin + path, { ...init, redirect: 'error', signal: AbortSignal.timeout(15000) });
  const response = await get('/api/health');
  const health = await response.json().catch(() => null);
  if (!response.ok || !health?.ok || health.service !== 'esogram-api' ||
      !health.keys?.db || !health.keys?.email_resend || !health.keys?.support_email_webhook) {
    throw new Error(origin + '/api/health: support configuration missing or unavailable (' + response.status + ')');
  }
  for (const [path, status, code] of [
    ['/api/settings/report', 401, 'unauthorized'],
    ['/report/problem', 401, 'unauthorized'],
    ['/api/webhooks/resend', 400, 'invalid_webhook'],
  ]) {
    const result = await get(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    if (result.status !== status || (await result.json()).error?.code !== code) {
      throw new Error(origin + path + ': unexpected response (' + result.status + ')');
    }
  }
}

/** Require all public website aliases to redirect to the HTTPS apex host. */
export async function verifyCanonicalRedirects(fetchImpl = fetch) {
  const cases = [
    ['http://esogram.com/', 'https://esogram.com/'],
    ['http://www.esogram.com/', 'https://esogram.com/'],
    ['https://www.esogram.com/', 'https://esogram.com/'],
  ];
  for (const [source, target] of cases) {
    const response = await fetchImpl(source, {
      redirect: 'manual',
      signal: AbortSignal.timeout(10000),
    });
    const location = response.headers.get('location');
    if (response.status === 301 && source === 'http://www.esogram.com/' && location === 'https://www.esogram.com/') {
      // Cloudflare may upgrade HTTP to HTTPS before the Worker redirects www to the apex.
      const next = await fetchImpl(location, { redirect: 'manual', signal: AbortSignal.timeout(10000) });
      const nextLocation = next.headers.get('location');
      if (next.status === 301 && nextLocation === target) continue;
      throw new Error(source + ' must return HTTP 301 to ' + target + ' (got ' + response.status + ', ' + location + ' then ' + next.status + ', ' + nextLocation + ')');
    }
    if (response.status !== 301 || location !== target) {
      throw new Error(source + ' must return HTTP 301 to ' + target + ' (got ' + response.status + ', ' + location + ')');
    }
  }
}
