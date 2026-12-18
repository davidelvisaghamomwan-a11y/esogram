/**
 * Offline copy of the first Home page, so the feed shows at once on open.
 *
 * The cache is keyed by account and feed view. `lib/feed.ts` stays the only
 * network layer; this module only reads and writes AsyncStorage and offers one
 * `syncHomeCache` entry point for the background refresh.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { usableAge } from './backgroundSyncPolicy';
import { isFeedApiConfigured, loadHomeFeed, type FeedPost, type FeedStory, type FeedViewKey } from './feed';
import { aiCharacters, type AiCharacter, type AiCharacterEntry } from './aiCharactersApi';

const PREFIX = 'esogram.home.cache.v1';
const LAST_ACCOUNT_KEY = 'esogram.home.cache.account';
const HOME_PAGE_SIZE = 10;

/** The last account whose Home page was saved, for the OS background task. */
async function rememberAccount(account: string) {
  if (account) await AsyncStorage.setItem(LAST_ACCOUNT_KEY, account).catch(() => {});
}

export type CachedHome = {
  posts: FeedPost[];
  stories: FeedStory[];
  cursor: string | null;
  savedAt: number;
};

export type CachedAi = {
  characters: AiCharacter[];
  posts: AiCharacterEntry[];
  next: string | null;
  savedAt: number;
};

function key(account: string, name: string) {
  return `${PREFIX}:${account || 'guest'}:${name}`;
}

async function readJson<T>(storageKey: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(storageKey);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    // A corrupt entry is the same as no entry.
    return null;
  }
}

export async function readCachedHome(account: string, view: FeedViewKey): Promise<CachedHome | null> {
  const value = await readJson<CachedHome>(key(account, `home:${view}`));
  if (!value || !Array.isArray(value.posts)) return null;
  if (!usableAge(value.savedAt)) {
    await AsyncStorage.removeItem(key(account, `home:${view}`)).catch(() => {});
    return null;
  }
  return value;
}

export function writeCachedHome(
  account: string,
  view: FeedViewKey,
  page: { posts: FeedPost[]; stories: FeedStory[]; cursor: string | null }
): void {
  void rememberAccount(account);
  void AsyncStorage.setItem(
    key(account, `home:${view}`),
    JSON.stringify({ ...page, savedAt: Date.now() } satisfies CachedHome)
  ).catch(() => {});
}

export async function readCachedAi(account: string): Promise<CachedAi | null> {
  const value = await readJson<CachedAi>(key(account, 'ai'));
  if (!value || !Array.isArray(value.posts)) return null;
  return value;
}

export function writeCachedAi(
  account: string,
  page: { characters: AiCharacter[]; posts: AiCharacterEntry[]; next: string | null }
): void {
  void rememberAccount(account);
  void AsyncStorage.setItem(
    key(account, 'ai'),
    JSON.stringify({ ...page, savedAt: Date.now() } satisfies CachedAi)
  ).catch(() => {});
}

/**
 * Fetches the newest Home page and AI character page and saves them.
 * Called when the app goes to the background, so the next open has fresh data.
 */
export async function syncHomeCache(account: string, view: FeedViewKey = 'forYou'): Promise<void> {
  if (!isFeedApiConfigured || !account) return;
  const [page, directory, aiPage] = await Promise.all([
    loadHomeFeed(null, HOME_PAGE_SIZE, view).catch(() => null),
    aiCharacters.list().catch(() => null),
    aiCharacters.posts().catch(() => null),
  ]);
  if (page && page.source === 'd1' && !page.error) {
    writeCachedHome(account, view, { posts: page.posts, stories: page.stories, cursor: page.cursor });
  }
  if (directory && aiPage) {
    writeCachedAi(account, {
      characters: Array.isArray(directory.characters) ? directory.characters : [],
      posts: (Array.isArray(aiPage.posts) ? aiPage.posts : []).filter(
        (post) => Boolean(post.media_url) || Boolean(post.media_urls?.length) || Boolean(post.body?.trim())
      ),
      next: aiPage.next ?? null,
    });
  }
}

/**
 * Syncs the saved Home page for the last signed-in account. Used by the OS
 * background task, where no screen or React state is available.
 */
export async function syncLastSyncedAccount(): Promise<void> {
  const account = await AsyncStorage.getItem(LAST_ACCOUNT_KEY).catch(() => null);
  if (!account) throw new Error('No account cached yet');
  await syncHomeCache(account, 'forYou');
}
