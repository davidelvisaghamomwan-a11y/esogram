import type { FilterName } from '@/src/types/create';

type ClipFilters = Record<string, { name: FilterName; intensity: number; online?: { id: string; name: string; lutText: string; licence: string; attribution: string } }>;

/** Preserve a clip's look when a timeline operation gives its copies new IDs. */
export function inheritClipFilter(filters: ClipFilters, sourceId: string, targetIds: string[]): ClipFilters {
  const source = filters[sourceId];
  if (!source || targetIds.length === 0) return filters;
  const next = { ...filters };
  for (const id of targetIds) next[id] = { ...source };
  return next;
}
