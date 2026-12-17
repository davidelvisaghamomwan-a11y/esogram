/** Verify the deployed site, Android association and API on one public host. */
export async function verifyDomainDeployment(host, expectedLinks, options = {}) {
  const fetchImpl = options.fetchImpl ?? fetch;
  const wait = options.wait ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const attempts = options.attempts ?? 12;
  const delayMs = options.delayMs ?? 5000;
  const onRetry = options.onRetry ?? ((message) => console.warn(message));

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const request = (path) => fetchImpl(host + path, { signal: AbortSignal.timeout(10000) });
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
        throw new Error(`${host} did not reach the Esogram API (${health.status})`);
      }
      return;
    } catch (error) {
      if (attempt === attempts) throw error;
      onRetry(`Domain verification attempt ${attempt}/${attempts} failed: ${error.message}; retrying in ${delayMs}ms.`);
      await wait(delayMs);
    }
  }
}
