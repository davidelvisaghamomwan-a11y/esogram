import AsyncStorage from '@react-native-async-storage/async-storage';
import type { RecentSearch } from '@/types/RecentSearch';

const keyFor = (account: string) => `esogram.recent-searches.v1:${encodeURIComponent(account)}`;
let writes: Promise<unknown> = Promise.resolve();

async function read(account: string): Promise<RecentSearch[]> {
  if (!account) return [];
  const raw = await AsyncStorage.getItem(keyFor(account));
  if (!raw) return [];
  try {
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return data.filter((item): item is RecentSearch => item && typeof item.id === 'string' && typeof item.name === 'string' && (item.type === 'person' || item.type === 'hashtag' || item.type === 'place') && typeof item.timestamp === 'number').sort((a, b) => b.timestamp - a.timestamp);
  } catch { return []; }
}

function queue<T>(action: () => Promise<T>): Promise<T> {
  const next = writes.then(action, action);
  writes = next.catch(() => {});
  return next;
}

export function getRecentSearches(account: string): Promise<RecentSearch[]> {
  return queue(() => read(account));
}
export function saveRecentSearch(account: string, item: RecentSearch): Promise<RecentSearch[]> {
  return queue(async () => {
    if (!account) return [];
    const rows = [item, ...(await read(account)).filter((row) => row.type !== item.type || row.id.toLowerCase() !== item.id.toLowerCase())]
      .sort((a, b) => b.timestamp - a.timestamp);
    let people = 0, hashtags = 0, places = 0;
    const limited = rows.filter((row) => row.type === 'person' ? ++people <= 10 : row.type === 'hashtag' ? ++hashtags <= 10 : ++places <= 10).slice(0, 20);
    await AsyncStorage.setItem(keyFor(account), JSON.stringify(limited));
    return limited;
  });
}
export function removeRecentSearch(account: string, type: RecentSearch['type'], id: string): Promise<RecentSearch[]> {
  return queue(async () => {
    if (!account) return [];
    const rows = (await read(account)).filter((row) => row.type !== type || row.id !== id);
    await AsyncStorage.setItem(keyFor(account), JSON.stringify(rows));
    return rows;
  });
}
export function clearAllRecentSearches(account: string): Promise<void> {
  return queue(async () => { if (account) await AsyncStorage.removeItem(keyFor(account)); });
}
