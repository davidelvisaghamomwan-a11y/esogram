const PROFILE_DATASET = 'gd_l1vikfch901nx3by4';
const POSTS_DISCOVER_DATASET = 'gd_lk5ns7kz21pck8jpis';

function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason ?? new Error('Bright Data request aborted.'));
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason ?? new Error('Bright Data request aborted.')); }, { once: true });
  });
}

async function brightDataDataset(env, datasetId, input, options = {}) {
  const apiKey = String(env.BRIGHTDATA_API_KEY ?? '').trim();
  if (!apiKey) throw new Error('Bright Data is not configured.');
  const params = new URLSearchParams({ dataset_id: datasetId, include_errors: 'true', format: 'json' });
  if (options.discover) {
    params.set('type', 'discover_new');
    params.set('discover_by', 'url');
    params.set('notify', 'false');
  }
  const headers = { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json', accept: 'application/json' };
  const signal = options.signal ?? AbortSignal.timeout(150000);
  const response = await fetch(`https://api.brightdata.com/datasets/v3/scrape?${params}`, {
    method: 'POST', headers,
    body: JSON.stringify({ input: [input], ...(options.discover ? { limit_per_input: 30 } : {}) }),
    signal,
  });
  const payload = await response.json().catch(() => null);
  if (response.status === 200 && Array.isArray(payload)) return payload;
  if (response.status === 200 && Array.isArray(payload?.data)) return payload.data;
  if (!([200, 202].includes(response.status) && payload?.snapshot_id)) {
    const detail = payload?.message || payload?.error || payload?.error_message || '';
    throw new Error(`Bright Data returned ${response.status}${detail ? `: ${String(detail).slice(0, 180)}` : '.'}`);
  }
  const snapshotId = String(payload.snapshot_id);
  for (let attempt = 0; attempt < 24; attempt += 1) {
    await wait(5000, signal);
    const progressResponse = await fetch(`https://api.brightdata.com/datasets/v3/progress/${encodeURIComponent(snapshotId)}`, { headers, signal });
    const progress = await progressResponse.json().catch(() => null);
    if (!progressResponse.ok) throw new Error(`Bright Data progress returned ${progressResponse.status}.`);
    if (progress?.status === 'failed' || progress?.status === 'canceled') {
      throw new Error(`Bright Data snapshot ${progress.status}: ${String(progress.error_message || 'no details').slice(0, 160)}`);
    }
    if (progress?.status !== 'ready') continue;
    const resultResponse = await fetch(`https://api.brightdata.com/datasets/v3/snapshot/${encodeURIComponent(snapshotId)}?format=json`, { headers, signal });
    const result = await resultResponse.json().catch(() => null);
    if (!resultResponse.ok) throw new Error(`Bright Data snapshot download returned ${resultResponse.status}.`);
    if (Array.isArray(result)) return result;
    if (Array.isArray(result?.data)) return result.data;
    throw new Error('Bright Data snapshot contained no valid records.');
  }
  throw new Error('Bright Data collection is still running; retry the import shortly.');
}

function firstString(...values) {
  return values.find(value => typeof value === 'string' && value.trim())?.trim() ?? null;
}
function mediaUrls(value) {
  if (!Array.isArray(value)) return [];
  return value.map(item => typeof item === 'string' ? item : firstString(item?.url, item?.video_url, item?.src))
    .filter(value => typeof value === 'string' && /^https?:\/\//i.test(value));
}
function normalizeBrightDataPost(row) {
  const url = firstString(row?.url, row?.post_url, row?.permalink);
  const shortcode = firstString(row?.shortcode, row?.shortCode, url?.match(/\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i)?.[1], row?.id);
  if (!shortcode) return null;
  const photos = [...new Set([...mediaUrls(row?.photos), ...mediaUrls(row?.images), ...mediaUrls(row?.carousel_media)])];
  const videos = [...new Set([...mediaUrls(row?.videos), ...mediaUrls(Array.isArray(row?.video) ? row.video : row?.video ? [row.video] : []), ...mediaUrls(row?.video_url ? [row.video_url] : [])])];
  const isReel = /\/reels?\//i.test(url ?? '') || String(row?.post_type ?? row?.type ?? '').toLowerCase() === 'reel';
  const isVideo = videos.length > 0 || Boolean(row?.is_video) || isReel;
  const images = photos.length ? photos : mediaUrls([row?.display_url, row?.thumbnail_url, row?.cover_url]);
  const children = [
    ...images.map(displayUrl => ({ type: 'image', displayUrl })),
    ...videos.map(videoUrl => ({ type: 'video', videoUrl })),
  ];
  return {
    id: String(row?.id ?? shortcode), shortCode: shortcode, shortcode,
    url: url || `https://www.instagram.com/${isReel ? 'reel' : 'p'}/${shortcode}/`,
    caption: firstString(row?.description, row?.caption, row?.text) ?? '',
    timestamp: firstString(row?.date_posted, row?.taken_at, row?.timestamp, row?.date),
    images, videoUrl: videos[0] ?? null, videos, childPosts: children,
    type: isVideo ? 'Video' : images.length > 1 ? 'Sidecar' : 'Image',
    productType: isReel ? 'clips' : images.length > 1 ? 'carousel_container' : 'image',
    displayUrl: images[0] ?? null,
    videoDuration: Number(row?.videos_duration ?? row?.video_duration) || undefined,
  };
}

export async function brightDataInstagramPage(env, username, deadline) {
  if (!String(env.BRIGHTDATA_API_KEY ?? '').trim()) throw new Error('Bright Data is not configured.');
  const signal = deadline ? AbortSignal.any([deadline, AbortSignal.timeout(150000)]) : AbortSignal.timeout(150000);
  const profileUrl = `https://www.instagram.com/${encodeURIComponent(username)}/`;
  const [profiles, discovered] = await Promise.all([
    brightDataDataset(env, PROFILE_DATASET, { url: profileUrl }, { signal }),
    brightDataDataset(env, POSTS_DISCOVER_DATASET, { url: profileUrl, num_of_posts: 30, post_type: '' }, { discover: true, signal }),
  ]);
  const rawProfile = profiles.find(item => item && typeof item === 'object' && !item.error) ?? {};
  const profileUsername = firstString(rawProfile.username, rawProfile.user_name, rawProfile.handle) ?? username;
  const profile = {
    username: profileUsername,
    full_name: firstString(rawProfile.full_name, rawProfile.fullName, rawProfile.name) ?? profileUsername,
    biography: firstString(rawProfile.biography, rawProfile.bio) ?? '',
    profile_pic_url: firstString(rawProfile.profile_pic_url, rawProfile.profile_picture, rawProfile.avatar_url, rawProfile.profile_image),
    external_url: firstString(rawProfile.external_url, rawProfile.externalUrl),
    followers: Number(rawProfile.followers ?? rawProfile.followers_count ?? 0),
    following: Number(rawProfile.following ?? rawProfile.following_count ?? 0),
    is_verified: Boolean(rawProfile.is_verified ?? rawProfile.verified),
    is_private: Boolean(rawProfile.is_private),
  };
  if (profile.is_private) throw new Error('Bright Data reports that this Instagram profile is private.');
  const posts = discovered.map(normalizeBrightDataPost).filter(Boolean);
  return { profile, posts, next: '', mediaItems: posts, provider: 'brightdata' };
}

export async function brightDataInstagramPosts(env, username, limit = 30, deadline) {
  const page = await brightDataInstagramPage(env, username, deadline);
  return page.mediaItems.slice(0, Math.max(1, Math.min(30, Number(limit) || 30)));
}
