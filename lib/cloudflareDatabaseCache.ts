import { apiRequest } from '@/lib/api';
import type { D1Overview, R2Object, R2Overview } from './cloudflareDatabase';

export type R2Inventory = {
  overview: R2Overview;
  objects: R2Object[];
  objectCount: number;
  storageBytes: number;
  complete: boolean;
};

let d1Cache: D1Overview | null = null;
let d1InFlight: Promise<D1Overview> | null = null;
let r2Cache: R2Inventory | null = null;
let r2InFlight: Promise<R2Inventory> | null = null;

export function peekD1Overview(): D1Overview | null {
  return d1Cache;
}

/** Load the D1 overview once; later screens reuse the cached full table list. */
export async function loadD1Overview(force = false): Promise<D1Overview> {
  if (!force && d1Cache) return d1Cache;
  if (!force && d1InFlight) return d1InFlight;
  const request = apiRequest<D1Overview>('/api/admin/database/overview')
    .then((result) => {
      d1Cache = result;
      return result;
    })
    .finally(() => {
      d1InFlight = null;
    });
  d1InFlight = request;
  return request;
}

export function peekR2Inventory(): R2Inventory | null {
  return r2Cache;
}

/** Load the R2 summary and full object list once for accurate folder counts. */
export async function loadR2Inventory(force = false): Promise<R2Inventory> {
  if (!force && r2Cache) return r2Cache;
  if (!force && r2InFlight) return r2InFlight;
  const request = Promise.all([
    apiRequest<R2Overview>('/api/admin/storage/r2'),
    apiRequest<{ objects?: R2Object[]; truncated?: boolean }>('/api/admin/storage/r2/objects?full=1'),
  ])
    .then(([overview, full]) => {
      const objects = Array.isArray(full.objects) ? full.objects : [];
      const result: R2Inventory = {
        overview,
        objects,
        objectCount: objects.length,
        storageBytes: objects.reduce((total, object) => total + Number(object.size || 0), 0),
        complete: Boolean(overview.complete) && !full.truncated,
      };
      r2Cache = result;
      return result;
    })
    .finally(() => {
      r2InFlight = null;
    });
  r2InFlight = request;
  return request;
}
