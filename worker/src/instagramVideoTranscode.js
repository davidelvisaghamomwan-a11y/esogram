/**
 * Compress an Instagram video with Cloudflare Stream before it goes to R2.
 *
 * Stream copies the source URL, encodes it to H.264 MP4 and hands back a
 * download link. This is how an Instagram video is compressed before R2: an
 * encoded H.264 MP4 takes the place of the raw source file. Returns null when
 * the Stream token or account is not configured, so the caller can try
 * another path.
 */
import { MAX_IMPORT_VIDEO_BYTES } from './mediaLimits.js';

function streamTimeout(ms, deadline) {
  const timeout = AbortSignal.timeout(ms);
  return deadline ? AbortSignal.any([deadline, timeout]) : timeout;
}

export async function transcodeInstagramVideoToMp4(env, sourceUrl, deadline) {
  const token = String(env.CLOUDFLARE_STREAM_API_TOKEN ?? '').trim();
  const accountId = String(env.CLOUDFLARE_ACCOUNT_ID ?? '').trim();
  if (!token || !accountId) return null;
  const base = `https://api.cloudflare.com/client/v4/accounts/${accountId}/stream`;
  const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
  const request = async (path, method = 'GET', body) => {
    const response = await fetch(`${base}${path}`, {
      method, headers, ...(body ? { body: JSON.stringify(body) } : {}),
      signal: streamTimeout(12000, deadline),
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok || payload?.success === false) {
      const detail = payload?.errors?.map((item) => item.message).filter(Boolean).join('; ');
      throw new Error(`Cloudflare Stream request failed (${response.status})${detail ? `: ${detail}` : ''}`);
    }
    return payload?.result ?? {};
  };
  let uid = null;
  try {
    const created = await request('/copy', 'POST', {
      url: sourceUrl,
      meta: { name: 'Esogram Instagram import' },
      requireSignedURLs: false,
    });
    uid = String(created.uid ?? '');
    if (!/^[a-f0-9]{32}$/i.test(uid)) throw new Error('Cloudflare Stream did not return a valid video ID.');
    let video = created;
    for (let attempt = 0; attempt < 18 && !video.readyToStream; attempt += 1) {
      if (deadline?.aborted) throw new Error('Instagram import deadline reached during video encoding.');
      await new Promise((resolve) => setTimeout(resolve, 1000));
      video = await request(`/${uid}`);
      if (video.status?.state === 'error') throw new Error('Cloudflare Stream could not encode the imported video.');
    }
    if (!video.readyToStream) throw new Error('Cloudflare Stream video encoding is still processing.');
    let download = await request(`/${uid}/downloads/default`, 'POST', {});
    for (let attempt = 0; attempt < 18 && download.default?.status !== 'ready'; attempt += 1) {
      if (deadline?.aborted) throw new Error('Instagram import deadline reached while preparing the MP4.');
      await new Promise((resolve) => setTimeout(resolve, 1000));
      download = await request(`/${uid}/downloads`);
      if (download.default?.status === 'error') throw new Error('Cloudflare Stream MP4 generation failed.');
    }
    const mp4Url = download.default?.url;
    if (download.default?.status !== 'ready' || !mp4Url) throw new Error('Cloudflare Stream MP4 is not ready yet.');
    const mp4Response = await fetch(mp4Url, { redirect: 'follow', signal: streamTimeout(20000, deadline) });
    if (!mp4Response.ok) throw new Error(`Cloudflare Stream MP4 download failed (${mp4Response.status}).`);
    const declared = Number(mp4Response.headers.get('content-length') ?? 0);
    if (declared > MAX_IMPORT_VIDEO_BYTES) throw new Error('Encoded MP4 exceeds the import size limit.');
    const bytes = new Uint8Array(await mp4Response.arrayBuffer());
    if (!bytes.length || bytes.length > MAX_IMPORT_VIDEO_BYTES) throw new Error('Encoded MP4 is empty or exceeds the import size limit.');
    const type = (mp4Response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
    if (type && type !== 'video/mp4' && type !== 'application/octet-stream') throw new Error('Cloudflare Stream returned an unexpected video format.');
    return { bytes, type: 'video/mp4', streamUid: uid };
  } finally {
    if (uid) {
      await fetch(`${base}/${uid}`, { method: 'DELETE', headers, signal: streamTimeout(5000, deadline) }).catch(() => {});
    }
  }
}


/** Encode an authenticated Drive download with Stream, returning its MP4 for R2. */
export async function transcodeVideoBytesToMp4(env, sourceBytes, sourceType, fileName = 'google-drive-import') {
  const token = String(env.CLOUDFLARE_STREAM_API_TOKEN ?? '').trim();
  const accountId = String(env.CLOUDFLARE_ACCOUNT_ID ?? '').trim();
  if (!token || !accountId) return null;
  const base = `https://api.cloudflare.com/client/v4/accounts/${accountId}/stream`;
  const headers = { authorization: `Bearer ${token}` };
  let uid = null;
  try {
    const form = new FormData();
    form.append('file', new Blob([sourceBytes], { type: sourceType }), fileName || 'video');
    const upload = await fetch(base, { method: 'POST', headers, body: form, signal: AbortSignal.timeout(60000) });
    const uploaded = await upload.json().catch(() => null);
    if (!upload.ok || uploaded?.success === false) throw new Error('Cloudflare Stream could not accept this video for compression.');
    uid = String(uploaded?.result?.uid ?? '');
    if (!/^[a-f0-9]{32}$/i.test(uid)) throw new Error('Cloudflare Stream returned an invalid video ID.');
    const request = async (path, method = 'GET', body) => {
      const response = await fetch(`${base}${path}`, {
        method, headers: { ...headers, ...(body ? { 'content-type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(15000),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || payload?.success === false) throw new Error('Cloudflare Stream processing request failed.');
      return payload?.result ?? {};
    };
    let video = uploaded.result;
    for (let attempt = 0; attempt < 45 && !video.readyToStream; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      video = await request(`/${uid}`);
      if (video.status?.state === 'error') throw new Error('Cloudflare Stream could not encode this video.');
    }
    if (!video.readyToStream) throw new Error('Cloudflare Stream encoding timed out.');
    let download = await request(`/${uid}/downloads/default`, 'POST', {});
    for (let attempt = 0; attempt < 45 && download.default?.status !== 'ready'; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      download = await request(`/${uid}/downloads`);
      if (download.default?.status === 'error') throw new Error('Cloudflare Stream MP4 generation failed.');
    }
    if (download.default?.status !== 'ready' || !download.default?.url) throw new Error('Compressed MP4 is not ready.');
    const response = await fetch(download.default.url, { redirect: 'follow', signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error('Could not download the compressed MP4.');
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length < 12 || bytes.length > MAX_IMPORT_VIDEO_BYTES || String.fromCharCode(...bytes.slice(4, 8)) !== 'ftyp') {
      throw new Error('Cloudflare Stream returned an invalid or oversized MP4.');
    }
    return { bytes, type: 'video/mp4' };
  } finally {
    if (uid) await fetch(`${base}/${uid}`, { method: 'DELETE', headers, signal: AbortSignal.timeout(5000) }).catch(() => {});
  }
}
