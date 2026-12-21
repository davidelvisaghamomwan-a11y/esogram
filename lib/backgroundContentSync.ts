import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import * as Battery from 'expo-battery';
import { digestStringAsync, CryptoDigestAlgorithm } from 'expo-crypto';
import { fetch } from 'expo/fetch';
import { File } from 'expo-file-system';
import { API_BASE_URL } from './config';
import { auth } from './firebase';
import { loadSession } from './session';
import { apiRequest } from './api';
import { loadHomeFeed } from './feed';
import { fetchStoryFeed } from './storyApi';
import { fetchReelPage } from './reels';
import { fetchThreads, fetchThreadMessages, type MessageRow } from './dmApi';
import { fetchNotificationPage } from './notificationApi';
import type { NotificationRow } from './notificationData';
import {
  BACKGROUND_SYNC_MODE_KEY, backgroundSessionOwner, nativeSync, readBackgroundContent, syncMediaDirectory, writeBackgroundContent,
  type BackgroundContent,
} from './backgroundContentCache';
import {
  CACHE_MAX_BYTES, SNAPSHOT_MAX_BYTES, syncAllowance, usableAge, type BackgroundSyncMode,
} from './backgroundSyncPolicy';

export async function getBackgroundSyncMode(): Promise<BackgroundSyncMode> {
  if (!nativeSync()) return 'off';
  const value = await AsyncStorage.getItem(BACKGROUND_SYNC_MODE_KEY);
  // Default to any connected network (WiFi or mobile data).
  return value === 'off' || value === 'wifi' ? value : 'data';
}

async function allowance() {
  const mode = await getBackgroundSyncMode();
  if (mode === 'off') return null;
  const [network, power] = await Promise.all([NetInfo.fetch(), Battery.getPowerStateAsync()]);
  return syncAllowance(mode, network, power,
    power.batteryState === Battery.BatteryState.CHARGING || power.batteryState === Battery.BatteryState.FULL);
}

const within = async <T>(work: Promise<T>, ms: number): Promise<T | null> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([work.catch(() => null), new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), ms); })]);
  } finally {
    if (timer) clearTimeout(timer);
  }
};

function mediaUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.origin === new URL(API_BASE_URL).origin && url.pathname.startsWith('/media/');
  } catch { return false; }
}

const extensions: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'video/mp4': 'mp4',
};

async function download(url: string, token: string, maxBytes: number, isVideo: boolean, owner: string, externalSignal?: AbortSignal) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  const abortFromCaller = () => controller.abort();
  externalSignal?.addEventListener('abort', abortFromCaller, { once: true });
  if (externalSignal?.aborted) controller.abort();
  let file: File | undefined;
  let saved = false;
  try {
    const headers = { Authorization: `Bearer ${token}` };
    const options = { headers, signal: controller.signal, redirect: 'error' as const };
    const head = await fetch(url, { ...options, method: 'HEAD' });
    const type = (head.headers.get('content-type') ?? '').split(';')[0];
    const size = Number(head.headers.get('content-length'));
    const ext = extensions[type];
    if (!head.ok || !ext || isVideo !== (ext === 'mp4') || size <= 0 || size > maxBytes) return null;
    const current = await allowance();
    if (!current || size > (isVideo ? current.videoBytes : current.imageBytes) ||
      await backgroundSessionOwner() !== owner) return null;
    const dir = syncMediaDirectory();
    dir.create({ idempotent: true, intermediates: true });
    const name = `${await digestStringAsync(CryptoDigestAlgorithm.SHA256, `${owner}:\n${url}`)}.${ext}`;
    file = new File(dir, name);
    const response = await fetch(url, options);
    if (!response.ok || !response.body || response.headers.get('content-type')?.split(';')[0] !== type) return null;
    const reader = response.body.getReader();
    file.create({ overwrite: true });
    const handle = file.open();
    let written = 0;
    try {
      while (true) {
        if (controller.signal.aborted) return null;
        const { value, done } = await reader.read();
        if (done) break;
        written += value.length;
        if (written > size) return null;
        handle.writeBytes(value);
      }
    } finally {
      handle.close();
      void reader.cancel().catch(() => {});
    }
    if (written !== size || await backgroundSessionOwner() !== owner || await getBackgroundSyncMode() === 'off') return null;
    saved = true;
    return { name, size, savedAt: Date.now() };
  } catch { return null; }
  finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', abortFromCaller);
    if (!saved && file?.exists) file.delete();
  }
}

function firstAuthors(rows: Awaited<ReturnType<typeof fetchStoryFeed>>) {
  const authors = new Set<string>();
  return (rows ?? []).filter((row) => {
    if (!row.visibility_verified || row.audience !== 'EVERYONE' || Date.parse(row.expires_at) <= Date.now() ||
      authors.has(row.user_id) || authors.size >= 10) return false;
    authors.add(row.user_id);
    return true;
  });
}

function backgroundNotificationBody(row: NotificationRow): string {
  const actor = row.actor?.username ? `@${row.actor.username}` : 'Someone';
  switch (row.type) {
    case 'message': return `${actor} sent you a message`;
    case 'like': return `${actor} liked your post`;
    case 'comment': return `${actor} commented on your post`;
    case 'follow': return `${actor} started following you`;
    case 'follow_request': return `${actor} requested to follow you`;
    case 'tag': return `${actor} tagged you in a post`;
    case 'story_mention': return `${actor} mentioned you in their story`;
    case 'caption_mention': return `${actor} mentioned you in a caption`;
    case 'comment_mention': return `${actor} mentioned you in a comment`;
    case 'story_reply': return `${actor} replied to your story`;
    case 'follow_accepted': return `${actor} accepted your follow request`;
    default: return `${actor} sent you an update`;
  }
}

const ALERTED_KEY_PREFIX = 'esogram.background-alerts.v1:';
const ALERTED_MAX = 200;

/** Notification ids this background task already alerted for one account. */
async function readAlertedIds(owner: string): Promise<Set<string>> {
  try {
    const raw = await AsyncStorage.getItem(`${ALERTED_KEY_PREFIX}${owner}`);
    const ids = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}

async function rememberAlertedIds(owner: string, ids: string[]): Promise<void> {
  if (!ids.length) return;
  try {
    const current = await readAlertedIds(owner);
    for (const id of ids) current.add(id);
    // Keep the newest ids only, so the record never grows without limit.
    const keep = [...current].slice(-ALERTED_MAX);
    await AsyncStorage.setItem(`${ALERTED_KEY_PREFIX}${owner}`, JSON.stringify(keep));
  } catch {
    // Losing the record can at worst repeat one alert.
  }
}

/**
 * Fallback alert for activity found by the background sync. The server push is
 * the normal path; this covers a device that missed it while the app was closed.
 * Presented alerts with the same event id are skipped, and so are ids this task
 * already alerted for the account, so clearing a push never brings it back.
 */
async function showBackgroundNotifications(
  rows: NotificationRow[], previous: BackgroundContent | null, owner: string
) {
  const old = previous?.notifications;
  if (!old || !rows.length) return;
  const seen = new Set(old.value.map((row) => row.id));
  const alerted = await readAlertedIds(owner);
  const fresh = rows.filter((row) =>
    !row.read_at && !seen.has(row.id) && !alerted.has(row.id) &&
    Date.parse(row.created_at) > old.savedAt
  );
  if (!fresh.length) return;
  const candidates = fresh.slice(0, 5);
  try {
    const Notifications = await import('expo-notifications');
    const permission = await Notifications.getPermissionsAsync();
    if (!permission.granted) return;
    const presented = await Notifications.getPresentedNotificationsAsync().catch(() => []);
    const already = new Set(
      presented.map(({ request }) => request.content.data?.eventId).filter((id): id is string => typeof id === 'string')
    );
    for (const row of candidates) {
      if (already.has(row.id)) continue;
      await Notifications.scheduleNotificationAsync({
        content: {
          title: 'Esogram',
          body: backgroundNotificationBody(row),
          data: {
            notificationId: row.id,
            eventId: row.id,
            recipientUid: owner,
            type: row.type,
            postId: row.post_id ?? '',
            threadId: row.thread_id ?? '',
            storyId: row.story_id ?? '',
          },
          sound: 'default',
        },
        trigger: { channelId: row.type === 'message' || row.thread_id ? 'messages' : 'default' },
      }).catch(() => {});
    }
    // A push that was already on screen counts as alerted too, so clearing it
    // cannot make the background task show the same row again later.
    await rememberAlertedIds(owner, candidates.map((row) => row.id));
  } catch {
    // A notification is best effort; the row stays in Activity.
  }
}

let running: Promise<void> | null = null;
let activeController: AbortController | null = null;

/** Stop background media sync as soon as the app returns to the foreground. */
export function cancelBackgroundSync() {
  activeController?.abort();
  activeController = null;
}

async function runSync() {
  const end = Date.now() + 24_000;
  if (!nativeSync() || !API_BASE_URL || !await allowance()) return;
  const controller = new AbortController();
  activeController = controller;
  const cancelled = () => controller.signal.aborted;
  try {
  await within(auth?.authStateReady() ?? Promise.resolve(), 3500);
  if (cancelled()) return;
  const owner = await backgroundSessionOwner();
  if (!owner) return;
  const token = await within(loadSession(), 3500);
  if (cancelled() || !token || await backgroundSessionOwner() !== owner) return;

  const previous = await readBackgroundContent();
  const cache: BackgroundContent = previous?.owner === owner ? previous : { owner };
  const timed = <T>(value: T) => ({ value, savedAt: Date.now() });
  const [home, stories, reels, threads, notices, profile] = await within(Promise.all([
    within(loadHomeFeed(null, 10, 'forYou'), 7500),
    within(fetchStoryFeed(), 7500), within(fetchReelPage(1, 5), 7500),
    within(fetchThreads(10), 7500), within(fetchNotificationPage(1), 7500),
    within(apiRequest<{ user?: { avatar_url?: string } }>('/api/me', undefined, 6500, false, true), 7500),
  ]), 8000) ?? [];
  if (cancelled() || await backgroundSessionOwner() !== owner || !await allowance()) return;

  if (home?.source === 'd1' && !home.error) cache.home = timed({ ...home, posts: home.posts.slice(0, 10).map(post => ({ ...post, comments: post.comments.slice(0, 3) })), stories: home.stories.slice(0, 10) });
  if (stories) cache.stories = timed(firstAuthors(stories));
  if (reels) cache.reels = timed(reels.slice(0, 5));
  if (notices) cache.notifications = timed(notices.slice(0, 30));
  if (notices && !cancelled()) await showBackgroundNotifications(notices, previous, owner);
  if (typeof profile?.user?.avatar_url === 'string') cache.profileAvatar = timed(profile.user.avatar_url);
  if (threads) {
    cache.threads = timed(threads.slice(0, 10));
    const messages: Record<string, MessageRow[]> = {};
    await Promise.all(threads.slice(0, 3).map(async ({ id }) => {
      const rows = await within(fetchThreadMessages(id, 15), 3500);
      if (rows) messages[id] = rows.slice(-15).map((row) => ({ ...row, story_thumbnail: null, story_caption: null }));
    }));
    if (Object.keys(messages).length) cache.messages = timed(messages);
  }

  // Age out each section independently and keep successful sections on partial outages.
  for (const key of ['home','stories','reels','threads','messages','notifications','profileAvatar'] as const) {
    const section = cache[key];
    if (section && !usableAge(section.savedAt)) delete cache[key];
  }
  if (cancelled() || !await allowance()) return;
  const dir = syncMediaDirectory();
  dir.create({ idempotent: true, intermediates: true });
  const media = cache.media ??= {};
  for (const [url, entry] of Object.entries(media)) {
    if (!usableAge(entry.savedAt)) delete media[url];
  }
  const retained = new Set(Object.values(media).map((entry) => entry.name));
  let used = 0;
  for (const file of dir.list()) {
    if (file instanceof File && retained.has(file.name) && used + file.size <= CACHE_MAX_BYTES - SNAPSHOT_MAX_BYTES) used += file.size;
    else if (file instanceof File) file.delete();
  }
  await writeBackgroundContent(cache);
  const candidates = new Map<string, boolean>();
  const queue = (value: unknown, video = false) => { if (mediaUrl(value)) candidates.set(value, video); };
  for (const post of cache.home?.value.posts ?? []) {
    queue(post.author.avatar);
    if (!post.sensitive) {
      const slide = post.media[0];
      queue(slide?.type === 'image' ? slide.url : slide?.thumbnail);
    }
  }
  for (const story of cache.stories?.value ?? []) {
    queue(story.avatar_url);
    queue(story.thumbnail_url);
    queue(story.media_url, story.media_type === 'VIDEO' || story.media_type === 'BOOMERANG');
  }
  queue(cache.profileAvatar?.value);
  for (const reel of cache.reels?.value ?? []) {
    if (!reel.sensitive) {
      queue(reel.poster);
      queue(reel.video, true);
    }
  }
  // Make room for current first-screen media instead of waiting for old
  // content to expire when a busy account reaches the byte limit.
  for (const [url, entry] of Object.entries(media)) {
    if (candidates.has(url)) continue;
    const file = new File(dir, entry.name);
    if (file.exists) {
      used -= file.size;
      file.delete();
    }
    delete media[url];
  }
  if (cancelled()) return;
  await writeBackgroundContent(cache);
  // Give first-screen photos priority over videos.
  for (const [url, isVideo] of [...candidates].sort((a, b) => Number(a[1]) - Number(b[1]))) {
    if (cancelled() || Date.now() > end || await backgroundSessionOwner() !== owner) break;
    if (media[url] && new File(dir, media[url].name).exists) continue;
    const allowed = await allowance();
    if (!allowed) break;
    const limit = Math.min(CACHE_MAX_BYTES - SNAPSHOT_MAX_BYTES - used, isVideo ? allowed.videoBytes : allowed.imageBytes);
    if (limit <= 0) break;
    const result = await download(url, token, limit, isVideo, owner, controller.signal);
    if (cancelled()) return;
    if (!result) continue;
    used += result.size;
    media[url] = { name: result.name, savedAt: result.savedAt };
    if (cancelled()) return;
    await writeBackgroundContent(cache);
  }
  } finally {
    if (activeController === controller) activeController = null;
  }
}

export function syncBackgroundContent() {
  if (!running) running = runSync().finally(() => { running = null; });
  return running;
}
