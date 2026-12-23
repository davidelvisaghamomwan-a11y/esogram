import NetInfo from '@react-native-community/netinfo';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiRequest } from './api';
import { auth } from './firebase';
import { isApiConfigured } from './config';
import { getAudiusStreamUrl } from './audius';
import { fetchGlobalTracks, type AudioTrack } from './globalMusic';
import { AUTO_MUSIC_HISTORY_LIMIT, rankAutoMusic, type AutoMusicCandidate, type AutoMusicContext, type AutoMusicResult } from './autoMusicRanking.js';

type Candidate = AudioTrack & AutoMusicCandidate;
type CatalogTrack = Omit<Candidate, 'mood' | 'previewUrl'>;
type Exposure = { id: string; artist: string; dismissed?: boolean };
type MusicContext = Omit<AutoMusicContext, 'recentAudioIds' | 'recentArtists'>;
const key = (owner: string, field: string) => `esogram.auto-music.v1:${encodeURIComponent(owner)}:${field}`;
const catalogKey = 'esogram.auto-music.v1:trending';
const catalogMaxAge = 7 * 86_400_000;

async function read<T>(storageKey: string, fallback: T): Promise<T> {
  try {
    const value = await AsyncStorage.getItem(storageKey);
    return value ? JSON.parse(value) as T : fallback;
  } catch {
    return fallback;
  }
}

let historyWrites: Promise<void> = Promise.resolve();

/** Local history is per account and includes only actual assignments or skips. */
export function rememberAutoMusic(owner: string, track: Exposure, dismissed = false): void {
  const storageKey = key(owner, 'history');
  historyWrites = historyWrites.then(async () => {
    const history = await read<Exposure[]>(storageKey, []);
    const index = history.findIndex((row) => row.id === track.id);
    if (dismissed && index >= 0) history[index] = { ...history[index], dismissed: true };
    else history.unshift({ id: track.id, artist: track.artist, dismissed });
    await AsyncStorage.setItem(storageKey, JSON.stringify(history.slice(0, AUTO_MUSIC_HISTORY_LIMIT)));
  }).catch(() => {});
}

export function reportAutoMusicDismissal(owner: string, track: Exposure): void {
  rememberAutoMusic(owner, track, true);
  if (isApiConfigured && owner !== 'anonymous' && auth?.currentUser?.uid === owner) {
    void apiRequest('/api/music/recommendations/dismiss', {
      method: 'POST',
      body: JSON.stringify({ trackId: track.id, artist: track.artist }),
    }, 3500, false, true).catch(() => {}); // The local penalty still applies offline.
  }
}

async function readTrending(): Promise<Candidate[]> {
  const data = await read<{ tracks: Candidate[]; cachedAt: number }>(catalogKey, { tracks: [], cachedAt: 0 });
  return Date.now() - data.cachedAt <= catalogMaxAge && Array.isArray(data.tracks) ? data.tracks : [];
}

function prefetchMetadata(owner: string, rows: Candidate[], signal?: AbortSignal) {
  if (signal?.aborted) return;
  if (rows.length) {
    void AsyncStorage.setItem(key(owner, 'alternatives'), JSON.stringify(rows)).catch(() => {});
  }
  if (!isApiConfigured) return;
  // Only fetch catalogue metadata. Never preload an alternative's audio bytes.
  void fetchGlobalTracks(undefined, 0, undefined, signal).then((tracks) => {
    if (tracks.length) return AsyncStorage.setItem(catalogKey, JSON.stringify({ tracks, cachedAt: Date.now() }));
  }).catch(() => {});
}

export async function loadAutoMusic(
  input: MusicContext,
  catalogue: AudioTrack[],
  signal?: AbortSignal,
): Promise<AutoMusicResult<Candidate>> {
  await historyWrites;
  const [history, alternatives, trending, connection] = await Promise.all([
    read<Exposure[]>(key(input.userId, 'history'), []),
    read<Candidate[]>(key(input.userId, 'alternatives'), []),
    readTrending(),
    NetInfo.fetch().catch(() => null),
  ]);
  const context = {
    ...input,
    recentAudioIds: history.map((row) => row.id),
    recentArtists: history.map((row) => row.artist),
  };
  const fallback = (rows: Candidate[] = []) =>
    rankAutoMusic([...rows, ...alternatives, ...trending, ...catalogue].filter((row) => Boolean(row.previewUrl)),
      context, history.filter((row) => row.dismissed));

  if (connection?.isConnected === false || connection?.isInternetReachable === false) {
    const ranked = fallback();
    return { primaryTrack: null, alternatives: ranked.primaryTrack ? [ranked.primaryTrack, ...ranked.alternatives] : [], reasonTag: 'no_match', confidence: 0 };
  }

  if (isApiConfigured && input.userId !== 'anonymous' && auth?.currentUser?.uid === input.userId) {
    const signals = { ...context, userId: undefined };
    try {
      const result = await apiRequest<AutoMusicResult<CatalogTrack>>('/api/music/recommendations', {
        method: 'POST', signal,
        body: JSON.stringify(signals),
      }, 3500, false, true);
      const toTrack = (row: CatalogTrack): Candidate => ({ ...row, mood: 'For You', previewUrl: getAudiusStreamUrl(row.id) });
      const converted = {
        ...result,
        primaryTrack: result.primaryTrack && toTrack(result.primaryTrack),
        alternatives: result.alternatives.map(toTrack),
      };
      prefetchMetadata(input.userId, converted.primaryTrack ? [converted.primaryTrack, ...converted.alternatives] : converted.alternatives, signal);
      // Use local feedback too: a dismissal may have happened without a connection.
      if (converted.primaryTrack && history.some((row) => row.dismissed && row.id === converted.primaryTrack?.id)) {
        return fallback([converted.primaryTrack, ...converted.alternatives]);
      }
      return converted;
    } catch {
      // The recommendation endpoint can fail independently of the music stream.
    }
  }

  const result = fallback();
  if (result.primaryTrack || !isApiConfigured) {
    prefetchMetadata(input.userId, [], signal);
    return result;
  }
  const rows = await fetchGlobalTracks(undefined, 0, undefined, signal).catch(() => []);
  if (rows.length) void AsyncStorage.setItem(catalogKey, JSON.stringify({ tracks: rows, cachedAt: Date.now() })).catch(() => {});
  return fallback(rows);
}
