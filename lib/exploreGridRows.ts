import type { ExplorePost } from '@/types/ExplorePost';

export type ExploreGridRow = { key: string; kind: 'large' | 'normal'; items: ExplorePost[] };

/** Each ten-item group starts with a large cell, when there are side cells to fill it. */
export function packExploreRows(posts: ExplorePost[]): ExploreGridRow[] {
  const rows: ExploreGridRow[] = [];
  for (let start = 0; start < posts.length; start += 10) {
    const group = posts.slice(start, start + 10);
    if (group.length >= 3) {
      rows.push({ key: `large-${group[0].id}`, kind: 'large', items: group.slice(0, 3) });
      for (let offset = 3; offset < group.length; offset += 3) {
        const items = group.slice(offset, offset + 3);
        rows.push({ key: `row-${items[0].id}`, kind: 'normal', items });
      }
    } else if (group.length) {
      rows.push({ key: `row-${group[0].id}`, kind: 'normal', items: group });
    }
  }
  return rows;
}
