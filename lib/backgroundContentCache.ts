import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { auth } from './firebase';
import { getAuthSessionToken } from './secureTokens';
import { SNAPSHOT_MAX_BYTES, usableAge } from './backgroundSyncPolicy';
import type { FeedPage } from './feed';
import type { StoryFeedRow } from './storyApi';
import type { Reel } from './reels';
import type { ThreadRow, MessageRow } from './dmApi';
import type { NotificationRow } from './notificationData';

const KEY = 'esogram.background-content.v2';
export const BACKGROUND_SYNC_MODE_KEY = 'esogram.home-background-refresh.v1';
export const nativeSync = () => Platform.OS === 'android' || Platform.OS === 'ios';
export const syncMediaDirectory = () => new Directory(Paths.cache, 'esogram-background-v2');
type Timed<T> = { savedAt: number; value: T };

export type BackgroundContent = {
  owner: string;
  home?: Timed<FeedPage>;
  stories?: Timed<StoryFeedRow[]>;
  reels?: Timed<Reel[]>;
  threads?: Timed<ThreadRow[]>;
  messages?: Timed<Record<string, MessageRow[]>>;
  notifications?: Timed<NotificationRow[]>;
  profileAvatar?: Timed<string>;
  media?: Record<string, { name: string; savedAt: number }>;
};

export async function backgroundSessionOwner() {
  if (!nativeSync()) return null;
  const uid = auth?.currentUser?.uid;
  if (!uid) return null;
  const session = await getAuthSessionToken();
  return auth?.currentUser?.uid === uid && session?.startsWith(`${uid}:`) ? uid : null;
}

export async function readBackgroundContent(): Promise<BackgroundContent | null> {
  const owner = await backgroundSessionOwner();
  if (!owner) return null;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const current = raw ? JSON.parse(raw) as BackgroundContent : null;
    return auth?.currentUser?.uid === owner && current?.owner === owner ? current : null;
  } catch { return null; }
}

export function freshSection<T>(section: Timed<T> | undefined): T | undefined {
  return section && usableAge(section.savedAt) ? section.value : undefined;
}

export async function writeBackgroundContent(snapshot: BackgroundContent) {
  if (await backgroundSessionOwner() !== snapshot.owner || await AsyncStorage.getItem(BACKGROUND_SYNC_MODE_KEY) === 'off') return;
  const json = JSON.stringify(snapshot);
  // A conservative UTF-8 upper bound without making a second copy in memory.
  if (json.length * 3 <= SNAPSHOT_MAX_BYTES) await AsyncStorage.setItem(KEY, json);
}

export async function clearBackgroundContent() {
  if (!nativeSync()) return;
  await AsyncStorage.removeItem(KEY);
  const dir = syncMediaDirectory();
  if (dir.exists) dir.delete();
}

export function cacheMediaUri(snapshot: BackgroundContent, uri: string) {
  const entry = snapshot.media?.[uri];
  if (!entry || !usableAge(entry.savedAt) || !/^[a-f0-9]{64}\.(?:jpg|png|webp|gif|mp4)$/.test(entry.name)) return uri;
  const file = new File(syncMediaDirectory(), entry.name);
  return file.exists ? file.uri : uri;
}

export function cacheMediaSource<T>(snapshot: BackgroundContent, source: T): T {
  return (typeof source === 'string' ? cacheMediaUri(snapshot, source) : source) as T;
}
