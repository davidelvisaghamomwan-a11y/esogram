/**
 * Read-only administrator explorer for the production R2 media bucket.
 * Uses the existing FILES R2 binding; never returns object bodies or signed URLs.
 */
const MAX_SCAN_PAGES = 5;
const PAGE_SIZE = 1000;
const PREVIEW_SIZE = 40;

function objectSummary(object) {
  return {
    key: object.key,
    size: Number(object.size ?? 0),
    uploaded: object.uploaded ? new Date(object.uploaded).toISOString() : null,
    etag: object.etag ?? null,
    contentType: object.httpMetadata?.contentType ?? null,
    storageClass: object.storageClass ?? 'Standard',
  };
}

export function r2AdminRoutes({ requireAdmin, json }) {
  async function overview(request, env) {
    await requireAdmin(request, env);
    if (!env.FILES) {
      return json({ bucket: 'esogram', available: false, error: 'R2 FILES binding is unavailable.' }, 503);
    }

    let cursor;
    let objectCount = 0;
    let storageBytes = 0;
    let pagesScanned = 0;
    let truncated = false;
    const sampleObjects = [];

    do {
      const result = await env.FILES.list({ limit: PAGE_SIZE, ...(cursor ? { cursor } : {}) });
      pagesScanned += 1;
      for (const object of result.objects ?? []) {
        objectCount += 1;
        storageBytes += Number(object.size ?? 0);
        if (sampleObjects.length < PREVIEW_SIZE) sampleObjects.push(objectSummary(object));
      }
      truncated = Boolean(result.truncated);
      cursor = result.cursor;
    } while (truncated && cursor && pagesScanned < MAX_SCAN_PAGES);

    return json({
      bucket: 'esogram',
      binding: 'FILES',
      available: true,
      objectCount,
      storageBytes,
      pagesScanned,
      scanLimit: MAX_SCAN_PAGES * PAGE_SIZE,
      complete: !truncated,
      hasMore: truncated,
      sampleObjects,
      refreshedAt: new Date().toISOString(),
      readOnly: true,
    });
  }

  async function objects(request, env) {
    await requireAdmin(request, env);
    if (!env.FILES) return json({ error: 'R2 FILES binding is unavailable.' }, 503);
    const url = new URL(request.url);
    const full = url.searchParams.get('full') === '1' || url.searchParams.get('all') === '1';
    if (full) {
      // The admin folder view needs the entire inventory once so its day and
      // hour counts add up. Use the same bounded scan as the overview.
      let cursor;
      let pagesScanned = 0;
      let truncated = false;
      const objects = [];
      do {
        const page = await env.FILES.list({
          limit: PAGE_SIZE,
          include: ['httpMetadata'],
          ...(cursor ? { cursor } : {}),
        });
        pagesScanned += 1;
        for (const object of page.objects ?? []) objects.push(objectSummary(object));
        truncated = Boolean(page.truncated);
        cursor = page.cursor;
      } while (truncated && cursor && pagesScanned < MAX_SCAN_PAGES);
      return json({
        bucket: 'esogram',
        objects,
        objectCount: objects.length,
        truncated,
        cursor: truncated ? cursor ?? null : null,
        pagesScanned,
        scanLimit: MAX_SCAN_PAGES * PAGE_SIZE,
        complete: !truncated,
        readOnly: true,
        refreshedAt: new Date().toISOString(),
      });
    }
    const rawCursor = url.searchParams.get('cursor');
    const result = await env.FILES.list({
      limit: 40,
      include: ['httpMetadata'],
      ...(rawCursor ? { cursor: rawCursor } : {}),
    });
    return json({
      bucket: 'esogram',
      objects: (result.objects ?? []).map(objectSummary),
      truncated: Boolean(result.truncated),
      cursor: result.truncated ? result.cursor ?? null : null,
      readOnly: true,
    });
  }

  return [
    ['GET', /^\/api\/admin\/storage\/r2$/, overview],
    ['GET', /^\/api\/admin\/storage\/r2\/objects$/, objects],
  ];
}
