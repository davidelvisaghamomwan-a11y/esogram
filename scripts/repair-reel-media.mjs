#!/usr/bin/env node
/**
 * Repair broken Esogram reel media in the production D1 (`Esogram`) and R2
 * bucket (`esogram`) through Wrangler.
 *
 * Manual use (the GitHub Actions workflow calls this):
 *   DRY_RUN=true node scripts/repair-reel-media.mjs
 *   DRY_RUN=false INCLUDE_VP9=true node scripts/repair-reel-media.mjs
 *
 * Enabled by default: the four broken reels listed in PRIMARY_TARGETS.
 * Opt-in: the eight VP9 AI reels in VP9_TARGETS, transcoded to H.264.
 *
 * The script never prints credentials or raw Wrangler output.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const BUCKET = process.env.R2_BUCKET || 'esogram';
const DATABASE = process.env.D1_DATABASE || 'Esogram';
const WRANGLER = process.env.WRANGLER_BIN || 'wrangler';
const FFMPEG = process.env.FFMPEG_BIN || 'ffmpeg';
const FFPROBE = process.env.FFPROBE_BIN || 'ffprobe';
const WORKER_ORIGIN = (process.env.WORKER_ORIGIN || 'https://esogram-api.davidelvisaghamomwan.workers.dev').replace(/\/+$/, '');

let dryRun = true;
if (process.env.DRY_RUN !== undefined) {
  dryRun = !['false', '0', 'no'].includes(String(process.env.DRY_RUN).trim().toLowerCase());
}
const includeVp9 = ['true', '1', 'yes'].includes(String(process.env.INCLUDE_VP9 || '').trim().toLowerCase());

const PRIMARY_TARGETS = [
  { id: 'c1f6882a-adc9-4d59-8d99-d40f30ae8fae', handle: 'rume_diaries', action: 'hide-if-missing' },
  { id: '99e03336-4a54-4146-9973-01187b492859', handle: 'the_faceguru', action: 'poster' },
  { id: '4356d473-ff8e-4691-95a0-885b65a6d546', handle: 'loudboss', action: 'poster' },
  { id: '35ba863c-cf50-4aa8-a213-95c41445dd93', handle: 'davidaghmomwan', action: 'transcode' },
];

const VP9_TARGETS = [
  'cdc0e54b-5057-4fa7-9b58-1a51061c43aa',
  '7b83f404-ec93-40b7-bc7f-226c09298b45',
  'ec119f9c-6c55-4722-b2c4-557248a11e70',
  'e04be178-1390-4bb7-bb22-b73acc944695',
  'd037b4c0-27a5-4566-b309-730d41c30de8',
  'bec1ee2f-2481-40ee-90b3-e8928f127afa',
  '4dd24334-33f4-4200-abe5-cafe53bc9ff8',
  '71b35fb3-d24d-4b93-85e2-8587d97703af',
].map((id) => ({ id, handle: null, action: 'transcode-vp9' }));

const failures = [];
const summaryLines = [];

function summary(line) {
  console.log(line);
  summaryLines.push(line);
}

function fail(id, message) {
  failures.push({ id, message });
  summary(`FAILED ${id}: ${message}`);
}

function sqlString(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

function wrangler(args) {
  return spawnSync(WRANGLER, args, { encoding: 'utf8', timeout: 30 * 60 * 1000 });
}

function d1(sql) {
  const result = wrangler(['d1', 'execute', DATABASE, '--remote', '--json', '--command', sql]);
  if (result.error) throw new Error(`Wrangler D1 failed to start: ${result.error.code || 'error'}`);
  if (result.status !== 0) throw new Error(`Wrangler D1 query failed (exit ${result.status})`);
  let parsed;
  try {
    parsed = JSON.parse(result.stdout);
  } catch {
    throw new Error('Wrangler D1 did not return JSON');
  }
  const batches = Array.isArray(parsed) ? parsed : [parsed];
  const rows = [];
  for (const batch of batches) {
    if (batch && batch.success === false) throw new Error('Wrangler D1 reported an error');
    if (Array.isArray(batch?.results)) rows.push(...batch.results);
  }
  return rows;
}

function isNotFound(text) {
  return /does not exist|not found|no such key|nosuchkey|404|10007/i.test(text);
}

/** Downloads one R2 object to dest. Returns 'present', 'missing'; throws on other errors. */
function r2Download(key, dest) {
  const result = wrangler(['r2', 'object', 'get', `${BUCKET}/${key}`, '--remote', '--file', dest]);
  if (result.error) throw new Error(`Wrangler R2 failed to start: ${result.error.code || 'error'}`);
  if (result.status === 0) {
    if (!existsSync(dest) || statSync(dest).size === 0) return 'missing';
    return 'present';
  }
  const text = `${result.stdout || ''}\n${result.stderr || ''}`;
  if (isNotFound(text)) return 'missing';
  throw new Error(`R2 request failed for ${key} (exit ${result.status})`);
}

function r2Put(key, file, contentType) {
  const result = wrangler([
    'r2', 'object', 'put', `${BUCKET}/${key}`,
    '--remote', '--file', file, '--content-type', contentType, '--force',
  ]);
  if (result.error) throw new Error(`Wrangler R2 put failed to start: ${result.error.code || 'error'}`);
  if (result.status !== 0) throw new Error(`R2 upload failed for ${key} (exit ${result.status})`);
}

function probeCodec(file) {
  const result = spawnSync(FFPROBE, [
    '-v', 'error', '-select_streams', 'v:0',
    '-show_entries', 'stream=codec_name', '-of', 'default=nw=1:nk=1', file,
  ], { encoding: 'utf8' });
  if (result.status !== 0) throw new Error('ffprobe could not read the video');
  return (result.stdout || '').trim().split(/\s+/)[0].toLowerCase();
}

function extractFirstFrame(videoFile, posterFile) {
  const result = spawnSync(FFMPEG, [
    '-y', '-hide_banner', '-loglevel', 'error',
    '-i', videoFile, '-frames:v', '1', '-an', '-q:v', '2', posterFile,
  ], { encoding: 'utf8' });
  if (result.status !== 0) throw new Error('ffmpeg could not extract the first frame');
  if (!existsSync(posterFile) || statSync(posterFile).size === 0) throw new Error('ffmpeg produced an empty poster');
}

function transcodeH264(input, output) {
  const result = spawnSync(FFMPEG, [
    '-y', '-hide_banner', '-loglevel', 'error',
    '-i', input,
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
    '-c:a', 'aac',
    output,
  ], { encoding: 'utf8', timeout: 60 * 60 * 1000 });
  if (result.status !== 0) throw new Error('ffmpeg transcode to H.264 failed');
  if (!existsSync(output) || statSync(output).size === 0) throw new Error('ffmpeg produced an empty video');
  if (probeCodec(output) !== 'h264') throw new Error('ffmpeg output is not H.264');
}

/**
 * Confirms the live Worker serves a key with the expected content type.
 * D1 and R2 can take a moment to show a new write, so try a few times.
 */
async function verifyWorkerType(url, expectedType) {
  let lastError = 'no response';
  for (let attempt = 1; attempt <= 10; attempt += 1) {
    try {
      const response = await fetch(url, { headers: { range: 'bytes=0-1023' } });
      const type = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      await response.body?.cancel?.().catch(() => {});
      if ((response.ok || response.status === 206) && type === expectedType) {
        return { type, url };
      }
      lastError = response.ok || response.status === 206
        ? `content-type ${type || 'missing'}`
        : `HTTP ${response.status}`;
    } catch {
      lastError = 'network error';
    }
    if (attempt < 10) await new Promise((resolve) => setTimeout(resolve, 3000));
  }
  throw new Error(`Worker check failed for ${url}: ${lastError} instead of ${expectedType}`);
}

function servedUrl(key) {
  return `${WORKER_ORIGIN}/media/${String(key).replace(/^\/+/, '')}`;
}

function keyParts(imageKey) {
  const ext = path.extname(imageKey) || '';
  const stem = ext ? imageKey.slice(0, -ext.length) : imageKey;
  return { stem, ext };
}

function checkTools() {
  if (!process.env.CLOUDFLARE_API_TOKEN || !process.env.CLOUDFLARE_ACCOUNT_ID) {
    throw new Error('CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID must be set');
  }
  for (const [name, bin] of [[WRANGLER, [WRANGLER, '--version']], [FFMPEG, [FFMPEG, '-version']], [FFPROBE, [FFPROBE, '-version']]]) {
    const result = spawnSync(bin[0], bin.slice(1), { encoding: 'utf8' });
    if (result.error || result.status !== 0) throw new Error(`${name} is not available`);
  }
}

function readTargets() {
  const columns = d1("SELECT name FROM pragma_table_info('posts') WHERE name IN ('image_key','poster_key','deleted_at')")
    .map((row) => row.name);
  for (const column of ['image_key', 'poster_key', 'deleted_at']) {
    if (!columns.includes(column)) throw new Error(`posts.${column} column not found`);
  }
  const allTargets = includeVp9 ? [...PRIMARY_TARGETS, ...VP9_TARGETS] : PRIMARY_TARGETS;
  const ids = allTargets.map((target) => sqlString(target.id)).join(',');
  const rows = d1(`SELECT p.id, p.user_id, u.username, p.image_key, p.poster_key, p.media_type, p.deleted_at
    FROM posts p LEFT JOIN users u ON u.id = p.user_id
    WHERE p.id IN (${ids})`);
  const byId = new Map(rows.map((row) => [row.id, row]));
  const hasPostMedia = d1("SELECT name FROM sqlite_master WHERE type='table' AND name='post_media'").length > 0;
  const hasAiPosts = d1("SELECT name FROM sqlite_master WHERE type='table' AND name='ai_character_posts'").length > 0;
  const aiById = new Map();
  if (hasAiPosts) {
    const aiRows = d1(`SELECT id, media_key, media_keys, poster_key FROM ai_character_posts WHERE id IN (${ids})`);
    for (const aiRow of aiRows) aiById.set(aiRow.id, aiRow);
  }
  return { allTargets, byId, hasPostMedia, aiById };
}

function reportRows(allTargets, byId) {
  summary(`Mode: ${dryRun ? 'DRY RUN (no D1 or R2 changes)' : 'REPAIR'} | VP9 AI reels: ${includeVp9 ? 'included' : 'skipped (include_vp9=false)'}`);
  summary('D1 posts columns verified: image_key, poster_key, deleted_at.');
  summary('');
  summary('| Reel ID | Handle | Expected handle | media_type | image_key | poster_key | deleted_at |');
  summary('| --- | --- | --- | --- | --- | --- | --- |');
  for (const target of allTargets) {
    const row = byId.get(target.id);
    if (!row) {
      summary(`| ${target.id} | NOT IN D1 | ${target.handle ? '@' + target.handle : '(VP9 AI reel)'} | - | - | - | - |`);
      continue;
    }
    const handle = row.username ? '@' + row.username : '(none)';
    summary(`| ${target.id} | ${handle} | ${target.handle ? '@' + target.handle : '(VP9 AI reel)'} | ${row.media_type ?? ''} | ${row.image_key || '(empty)'} | ${row.poster_key || '(null)'} | ${row.deleted_at || '(null)'} |`);
  }
  summary('');
}

async function processTarget(target, row, hasPostMedia, aiRow, dir) {
  const id = target.id;
  const videoKey = row.image_key || '';
  const posterKey = row.poster_key || '';
  const { stem, ext } = keyParts(videoKey || `post/${row.user_id}/${id}`);
  const videoFile = path.join(dir, 'source' + (ext || '.mp4'));

  if (target.action === 'hide-if-missing') {
    if (!videoKey) {
      if (row.deleted_at) {
        summary(`${id}: image_key is empty and the row is already hidden (deleted_at set). No change.`);
        return;
      }
      if (dryRun) {
        summary(`${id}: image_key is empty. DRY RUN: would set deleted_at to hide the row.`);
      } else {
        d1(`UPDATE posts SET deleted_at = COALESCE(deleted_at, ${sqlString(new Date().toISOString())}) WHERE id = ${sqlString(id)}`);
        summary(`${id}: image_key is empty. Row hidden with deleted_at.`);
      }
      return;
    }
    const videoState = r2Download(videoKey, videoFile);
    let posterState = 'none';
    if (posterKey && posterKey !== videoKey) {
      posterState = r2Download(posterKey, path.join(dir, 'poster-check.jpg'));
    }
    summary(`${id}: R2 video (${videoKey}) is ${videoState}; poster (${posterKey || 'null'}) is ${posterState}.`);
    if (videoState === 'missing') {
      if (row.deleted_at) {
        summary(`${id}: already hidden (deleted_at set). No change.`);
        return;
      }
      if (dryRun) {
        summary(`${id}: DRY RUN: video is missing in R2, so the row would be hidden (deleted_at set).`);
      } else {
        d1(`UPDATE posts SET deleted_at = COALESCE(deleted_at, ${sqlString(new Date().toISOString())}) WHERE id = ${sqlString(id)}`);
        summary(`${id}: video is missing in R2. Row hidden with deleted_at.`);
      }
    } else {
      summary(`${id}: video exists in R2. Row is not hidden.`);
    }
    return;
  }

  if (!videoKey) throw new Error('image_key is empty');
  if (!videoKey.startsWith('post/') && !videoKey.startsWith('ai-character/')) {
    throw new Error('image_key is outside the post/ and ai-character/ prefixes');
  }

  const videoState = r2Download(videoKey, videoFile);
  if (videoState === 'missing') throw new Error(`video object is missing in R2: ${videoKey}`);
  summary(`${id}: video exists in R2: ${videoKey}`);

  if (target.action === 'poster') {
    let posterState = 'none';
    if (posterKey) {
      if (posterKey === videoKey) {
        throw new Error('poster_key points at the video file');
      }
      posterState = r2Download(posterKey, path.join(dir, 'poster-check.jpg'));
      if (posterState === 'present') {
        summary(`${id}: poster already exists in R2: ${posterKey}. No change.`);
        return;
      }
    }
    const newPosterKey = videoKey.startsWith('ai-character/') ? `${stem}-poster` : `${stem}-poster.jpg`;
    const aiNote = aiRow ? ' and ai_character_posts.poster_key' : '';
    if (dryRun) {
      summary(`${id}: poster is ${posterState === 'none' ? 'not set' : 'missing in R2'}. DRY RUN: would extract the first frame, upload it to ${newPosterKey}, and set posts.poster_key${aiNote}.`);
      return;
    }
    const posterFile = path.join(dir, 'poster.jpg');
    extractFirstFrame(videoFile, posterFile);
    r2Put(newPosterKey, posterFile, 'image/jpeg');
    d1(`UPDATE posts SET poster_key = ${sqlString(newPosterKey)} WHERE id = ${sqlString(id)} AND user_id = ${sqlString(row.user_id)}`);
    if (aiRow) {
      d1(`UPDATE ai_character_posts SET poster_key = ${sqlString(newPosterKey)} WHERE id = ${sqlString(id)} AND COALESCE(poster_key, '') = ''`);
    }
    const served = await verifyWorkerType(servedUrl(newPosterKey), 'image/jpeg');
    summary(`${id}: first frame uploaded to ${newPosterKey}; posts.poster_key${aiNote} updated. Worker serves it with content-type ${served.type} at ${served.url}.`);
    return;
  }

  if (target.action === 'transcode' || target.action === 'transcode-vp9') {
    const codec = probeCodec(videoFile);
    if (codec === 'h264') {
      summary(`${id}: codec is already h264. No change.`);
      return;
    }
    if (target.action === 'transcode-vp9' && !['vp9', 'vp09'].includes(codec)) {
      summary(`${id}: codec is ${codec || 'unknown'}, not VP9. No change.`);
      return;
    }
    const backupKey = `${stem}-original-backup${ext || '.mp4'}`;
    let newKey = `${stem}-h264.mp4`;
    if (newKey === videoKey) newKey = `${stem}-h264-transcoded${ext || '.mp4'}`;
    const aiNote = aiRow ? ' and ai_character_posts.media_key' : '';
    if (dryRun) {
      summary(`${id}: codec is ${codec}. DRY RUN: would back up the original to ${backupKey}, transcode to H.264 (libx264, yuv420p, +faststart, AAC) at ${newKey}, and update posts.image_key${aiNote}.`);
      return;
    }
    const backupType = ext.toLowerCase() === '.webm' ? 'video/webm' : 'video/mp4';
    r2Put(backupKey, videoFile, backupType);
    const outputFile = path.join(dir, 'output.mp4');
    transcodeH264(videoFile, outputFile);
    r2Put(newKey, outputFile, 'video/mp4');
    d1(`UPDATE posts SET image_key = ${sqlString(newKey)} WHERE id = ${sqlString(id)} AND image_key = ${sqlString(videoKey)}`);
    if (hasPostMedia) {
      d1(`UPDATE post_media SET image_key = ${sqlString(newKey)} WHERE post_id = ${sqlString(id)} AND image_key = ${sqlString(videoKey)}`);
    }
    if (aiRow) {
      let nextMediaKeys = null;
      if (aiRow.media_keys) {
        try {
          const parsed = JSON.parse(aiRow.media_keys);
          if (Array.isArray(parsed) && parsed.includes(videoKey)) {
            nextMediaKeys = JSON.stringify(parsed.map((key) => (key === videoKey ? newKey : key)));
          }
        } catch {
          nextMediaKeys = null;
        }
      }
      const mediaKeysSql = nextMediaKeys ? `, media_keys = ${sqlString(nextMediaKeys)}` : '';
      d1(`UPDATE ai_character_posts SET media_key = ${sqlString(newKey)}${mediaKeysSql} WHERE id = ${sqlString(id)}`);
    }
    const served = await verifyWorkerType(servedUrl(newKey), 'video/mp4');
    summary(`${id}: original backed up to ${backupKey}; H.264 copy uploaded to ${newKey}; posts.image_key${aiNote} updated. Worker serves it with content-type ${served.type} at ${served.url}.`);
  }
}

function writeStepSummary() {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (!file) return;
  try {
    const body = ['## Repair reel media', '', '```', ...summaryLines, '```', ''].join('\n');
    spawnSync('bash', ['-c', 'cat >> "$1"', '_', file], { input: body, encoding: 'utf8' });
  } catch {
    // Summary is optional.
  }
}

async function main() {
  try {
    checkTools();
    const { allTargets, byId, hasPostMedia, aiById } = readTargets();
    reportRows(allTargets, byId);

    for (const target of allTargets) {
      const row = byId.get(target.id);
      if (!row) {
        fail(target.id, 'row not found in D1 posts');
        continue;
      }
      if (target.handle && String(row.username || '').toLowerCase() !== target.handle.toLowerCase()) {
        summary(`${target.id}: WARNING expected @${target.handle} but D1 username is ${row.username ? '@' + row.username : '(none)'}.`);
      }
      const dir = mkdtempSync(path.join(tmpdir(), 'esogram-reel-repair-'));
      try {
        await processTarget(target, row, hasPostMedia, aiById.get(target.id) || null, dir);
      } catch (error) {
        fail(target.id, error instanceof Error ? error.message : String(error));
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }

    const vp9Note = includeVp9 ? '' : ` VP9 AI reels skipped (${VP9_TARGETS.length} IDs; set include_vp9=true to include).`;
    summary('');
    summary(`Done. Mode: ${dryRun ? 'dry run' : 'repair'}. Failures: ${failures.length}.${vp9Note}`);
    if (failures.length) process.exitCode = 1;
  } catch (error) {
    console.error(`ERROR: ${error instanceof Error ? error.message : 'repair script failed'}`);
    process.exitCode = 1;
  } finally {
    writeStepSummary();
  }
}

main();
