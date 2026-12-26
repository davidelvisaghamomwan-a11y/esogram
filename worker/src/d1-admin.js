/**
 * Read-only production D1 explorer for the Esogram administrator.
 * All SQL is constructed from verified sqlite_master/table_info metadata;
 * callers cannot submit SQL or write statements.
 */
const PRIVATE_COLUMN = /(password|token|secret|credential|private.?key|api.?key|session|recovery|otp|salt|hash|verification.?code)/i;

export function d1AdminRoutes({ requireAdmin, json, HttpError }) {
  async function overview(request, env) {
    await requireAdmin(request, env);
    const [tablesResult, pageCount, pageSize, freelist] = await Promise.all([
      env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name").all(),
      env.DB.prepare('PRAGMA page_count').first(),
      env.DB.prepare('PRAGMA page_size').first(),
      env.DB.prepare('PRAGMA freelist_count').first(),
    ]);
    const tables = (tablesResult.results ?? []).map((row) => row.name);
    const pages = Number(pageCount?.page_count ?? Object.values(pageCount ?? {})[0] ?? 0);
    const bytesPerPage = Number(pageSize?.page_size ?? Object.values(pageSize ?? {})[0] ?? 0);
    const freePages = Number(freelist?.freelist_count ?? Object.values(freelist ?? {})[0] ?? 0);
    return json({
      database: 'Esogram',
      source: 'live-production-d1',
      tableCount: tables.length,
      tables,
      storageBytes: pages * bytesPerPage,
      pageCount: pages,
      pageSizeBytes: bytesPerPage,
      freePages,
      readOnly: true,
      refreshedAt: new Date().toISOString(),
      queryMetrics: {
        tables: tablesResult.meta ?? null,
      },
    });
  }

  async function tableRows(request, env, params) {
    await requireAdmin(request, env);
    let table;
    try { table = decodeURIComponent(params.table ?? ''); } catch { throw new HttpError(400, 'invalid_table', 'Invalid table name.'); }
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(table) || table.startsWith('sqlite_') || table.startsWith('_cf_')) {
      throw new HttpError(400, 'invalid_table', 'That table cannot be inspected.');
    }
    const exists = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").bind(table).first();
    if (!exists) throw new HttpError(404, 'table_not_found', 'The requested table does not exist.');
    const quoted = '"' + table.replaceAll('"', '""') + '"';
    const schema = await env.DB.prepare('PRAGMA table_info(' + quoted + ')').all();
    const columns = (schema.results ?? [])
      .map((column) => String(column.name))
      .filter((name) => !PRIVATE_COLUMN.test(name));
    if (!columns.length) return json({ table, columns: [], rows: [], rowCount: 0, limit: 30, readOnly: true });
    const select = columns.map((name) => '"' + name.replaceAll('"', '""') + '"').join(', ');
    const result = await env.DB.prepare('SELECT ' + select + ' FROM ' + quoted + ' LIMIT 30').all();
    return json({
      table,
      columns,
      rows: result.results ?? [],
      rowCount: (result.results ?? []).length,
      limit: 30,
      readOnly: true,
      queryMetrics: result.meta ?? null,
    });
  }

  return [
    ['GET', /^\/api\/admin\/database\/overview$/, overview],
    ['GET', /^\/api\/admin\/database\/tables\/(?<table>[^/]+)$/, tableRows],
  ];
}
