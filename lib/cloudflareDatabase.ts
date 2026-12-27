/**
 * Pure grouping, formatting and search helpers for the admin Cloudflare
 * Database pages. The full D1 table list and R2 object inventory are fetched
 * once, cached, and grouped on the device so folder counts always add up.
 */

export type D1Overview = {
  database: string;
  source: string;
  tableCount: number;
  tables: string[];
  storageBytes: number;
  pageCount: number | null;
  pageSizeBytes: number;
  refreshedAt: string;
};

export type D1Table = {
  table: string;
  columns: string[];
  rows: Array<Record<string, unknown>>;
  rowCount: number;
  limit: number;
};

export type R2Object = {
  key: string;
  size: number;
  uploaded: string | null;
  etag: string | null;
  contentType: string | null;
  storageClass: string;
};

export type R2Overview = {
  bucket: string;
  binding: string;
  available: boolean;
  objectCount: number;
  storageBytes: number;
  pagesScanned: number;
  scanLimit: number;
  complete: boolean;
  hasMore: boolean;
  refreshedAt: string;
};

export type D1LetterFolder = {
  letter: string;
  count: number;
  tables: string[];
};

export type R2DayFolder = {
  key: string;
  label: string;
  count: number;
  size: number;
  objects: R2Object[];
};

export type R2HourFolder = {
  hour: number;
  label: string;
  count: number;
  size: number;
  objects: R2Object[];
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  return (bytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
}

/** Decimal storage figure used by the existing R2 usage card. */
export function formatStorageDecimal(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1_000_000) return (bytes / 1_000).toFixed(1) + ' KB';
  if (bytes < 1_000_000_000) return (bytes / 1_000_000).toFixed(2) + ' MB';
  return (bytes / 1_000_000_000).toFixed(2) + ' GB';
}

function trimZeroes(value: string): string {
  return value.replace(/\.0+$/, '');
}

/** Compact size for folder rows: 180 MB, 24 MB, 2.68 GB. */
export function formatCompactBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return trimZeroes((bytes / 1024).toFixed(1)) + ' KB';
  if (bytes < 1024 * 1024 * 1024) return trimZeroes((bytes / (1024 * 1024)).toFixed(1)) + ' MB';
  return trimZeroes((bytes / (1024 * 1024 * 1024)).toFixed(2)) + ' GB';
}

export function countLabel(count: number, singular: string, plural = singular + 's'): string {
  return `${Number(count).toLocaleString()} ${count === 1 ? singular : plural}`;
}

export function d1LetterOf(table: string): string {
  const first = String(table ?? '').trim().charAt(0).toUpperCase();
  return /^[A-Z]$/.test(first) ? first : '#';
}

/** Group table names into non-empty A-Z folders sorted A-Z. */
export function groupD1Tables(tables: string[]): D1LetterFolder[] {
  const groups = new Map<string, string[]>();
  const sorted = [...new Set(tables.map((name) => String(name)))].sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: 'base' })
  );
  for (const name of sorted) {
    const letter = d1LetterOf(name);
    const bucket = groups.get(letter);
    if (bucket) bucket.push(name);
    else groups.set(letter, [name]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (a === '#' ? 1 : b === '#' ? -1 : a.localeCompare(b)))
    .map(([letter, folderTables]) => ({ letter, count: folderTables.length, tables: folderTables }));
}

/** Search table names across every letter folder. Empty query returns []. */
export function searchD1Tables(tables: string[], query: string): string[] {
  const needle = String(query ?? '').trim().toLowerCase();
  if (!needle) return [];
  return [...new Set(tables.map((name) => String(name)))]
    .filter((name) => name.toLowerCase().includes(needle))
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
}

function objectTime(object: R2Object): number {
  const value = object.uploaded ? Date.parse(object.uploaded) : NaN;
  return Number.isFinite(value) ? value : 0;
}

export function sortR2Newest(objects: R2Object[]): R2Object[] {
  return [...objects].sort((a, b) => objectTime(b) - objectTime(a) || a.key.localeCompare(b.key));
}

/** Local-timezone day key (YYYY-MM-DD); invalid/missing upload date is 'unknown'. */
export function localDateKey(value: string | null | undefined): string {
  if (!value) return 'unknown';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'unknown';
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatDateKey(key: string): string {
  if (key === 'unknown') return 'Unknown date';
  const [year, month, day] = key.split('-').map(Number);
  if (!year || !month || !day || month < 1 || month > 12) return key;
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

export function localHourOf(value: string | null | undefined): number | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.getHours();
}

export function formatHour(hour: number): string {
  return `${String(Math.max(0, Math.min(23, Math.trunc(hour)))).padStart(2, '0')}:00`;
}

/** Group all R2 objects into day folders, newest day first. */
export function groupR2ByDay(objects: R2Object[]): R2DayFolder[] {
  const groups = new Map<string, R2Object[]>();
  for (const object of objects) {
    const key = localDateKey(object.uploaded);
    const bucket = groups.get(key);
    if (bucket) bucket.push(object);
    else groups.set(key, [object]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (a === 'unknown' ? 1 : b === 'unknown' ? -1 : b.localeCompare(a)))
    .map(([key, dayObjects]) => {
      const sorted = sortR2Newest(dayObjects);
      return {
        key,
        label: formatDateKey(key),
        count: sorted.length,
        size: sorted.reduce((total, object) => total + Number(object.size || 0), 0),
        objects: sorted,
      };
    });
}

/** Group one day's objects into non-empty hour folders, newest hour first. */
export function groupR2ByHour(objects: R2Object[]): R2HourFolder[] {
  const groups = new Map<number, R2Object[]>();
  for (const object of objects) {
    const hour = localHourOf(object.uploaded) ?? 0;
    const bucket = groups.get(hour);
    if (bucket) bucket.push(object);
    else groups.set(hour, [object]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => b - a)
    .map(([hour, hourObjects]) => {
      const sorted = sortR2Newest(hourObjects);
      return {
        hour,
        label: formatHour(hour),
        count: sorted.length,
        size: sorted.reduce((total, object) => total + Number(object.size || 0), 0),
        objects: sorted,
      };
    });
}

/** Search R2 object keys across all days. Empty query returns []. */
export function searchR2Objects(objects: R2Object[], query: string): R2Object[] {
  const needle = String(query ?? '').trim().toLowerCase();
  if (!needle) return [];
  return sortR2Newest(objects.filter((object) => String(object.key).toLowerCase().includes(needle)));
}
