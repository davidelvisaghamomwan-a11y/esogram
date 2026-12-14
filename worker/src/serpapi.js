/**
 * Server-side Google web search through SerpApi.
 * The API key is a Worker secret and is never returned to the client.
 */
export async function serpApiWebSearch(request, env) {
  const key = env.SERPAPI_API_KEY;
  if (!key) {
    return Response.json({ error: 'search_unavailable', message: 'Web search is not configured.' }, { status: 503 });
  }

  const url = new URL(request.url);
  const query = (url.searchParams.get('q') || '').trim().slice(0, 200);
  if (query.length < 2) {
    return Response.json({ error: 'invalid_query', message: 'Enter at least 2 characters.' }, { status: 400 });
  }

  const params = new URLSearchParams({
    engine: 'google',
    q: query,
    api_key: key,
    num: '10',
  });
  const country = (url.searchParams.get('gl') || '').trim().toLowerCase();
  const language = (url.searchParams.get('hl') || '').trim().toLowerCase();
  if (/^[a-z]{2}$/.test(country)) params.set('gl', country);
  if (/^[a-z]{2}$/.test(language)) params.set('hl', language);

  try {
    const response = await fetch(`https://serpapi.com/search.json?${params.toString()}`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(12000),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload.error) {
      // Do not forward provider diagnostics, which may contain sensitive details.
      return Response.json(
        { error: 'search_provider_error', message: 'Web search is temporarily unavailable.' },
        { status: response.status === 429 ? 429 : 502 }
      );
    }

    const results = (Array.isArray(payload.organic_results) ? payload.organic_results : [])
      .slice(0, 10)
      .map((item) => ({
        title: typeof item.title === 'string' ? item.title.slice(0, 300) : '',
        link: typeof item.link === 'string' && /^https?:\/\//i.test(item.link) ? item.link : '',
        snippet: typeof item.snippet === 'string' ? item.snippet.slice(0, 1200) : '',
        source: typeof item.source === 'string' ? item.source.slice(0, 120) : '',
        date: typeof item.date === 'string' ? item.date.slice(0, 80) : null,
      }))
      .filter((item) => item.title && item.link);

    return Response.json({ query, results });
  } catch {
    return Response.json(
      { error: 'search_timeout', message: 'Web search could not be reached. Please try again.' },
      { status: 504 }
    );
  }
}
