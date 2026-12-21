#!/usr/bin/env node
/**
 * Backfill missing poster frames for archived video stories.
 *
 * This runs on the server (or an admin workstation with Wrangler access), never
 * on a viewer's device. It reads each stored video from R2, extracts a frame
 * between 0.5 and 1 second with ffmpeg, stores the JPEG back in R2, and writes
 * poster_key to D1.
 *
 * Usage:
 *   node scripts/backfill-story-posters.mjs --remote
 *   node scripts/backfill-story-posters.mjs --remote --dry-run
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const args = new Set(process.argv.slice(2));
const remote = args.has('--local') ? !args.has('--local') : true;
const dryRun = args.has('--dry-run');
const bucket = process.env.R2_BUCKET || 'esogram';
const database = process.env.D1_DATABASE || 'Esogram';
const remoteFlag = remote ? ['--remote'] : ['--local'];

function run(command, commandArgs, options = {}) {
  const result = spawnSync(command, commandArgs, {
    encoding: 'utf8',
    stdio: options.capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
  });
  if (result.status !== 0) {
    throw new Error(`${command} ${commandArgs.join(' ')} failed with status ${result.status}`);
  }
  return result.stdout ?? '';
}

function sqlString(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

function posterKeyFor(mediaKey) {
  const suffix = mediaKey.replace(/\.[^./]+$/, '');
  return `${suffix}-poster.jpg`;
}

function listMissingPosters() {
  const sql = `SELECT id, user_id, media_key FROM stories
    WHERE media_type IN ('VIDEO','BOOMERANG')
      AND (poster_key IS NULL OR poster_key = '')
      AND save_to_archive = 1
    ORDER BY created_at DESC`;
  const output = run('npx', ['wrangler', 'd1', 'execute', database, ...remoteFlag, '--json', '--command', sql], { capture: true });
  const parsed = JSON.parse(output);
  const rows = Array.isArray(parsed) ? parsed.flatMap((item) => item.results ?? []) : [];
  return rows.filter((row) => row?.id && row?.user_id && row?.media_key);
}

function extractPoster(videoFile, posterFile) {
  const attempts = [0.75, 0.5];
  let lastError;
  for (const seconds of attempts) {
    try {
      run('ffmpeg', [
        '-y', '-hide_banner', '-loglevel', 'error',
        '-ss', String(seconds),
        '-i', videoFile,
        '-frames:v', '1',
        '-vf', 'scale=720:-2:force_original_aspect_ratio=decrease',
        '-q:v', '4',
        posterFile,
      ]);
      if (readFileSync(posterFile).byteLength > 0) return seconds;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError ?? new Error('ffmpeg produced no poster frame');
}

function main() {
  const rows = listMissingPosters();
  console.log(`Found ${rows.length} archived video stories without a poster.`);
  if (!rows.length || dryRun) return;
  let done = 0;
  const failed = [];
  for (const row of rows) {
    const dir = mkdtempSync(path.join(tmpdir(), 'esogram-story-poster-'));
    try {
      const videoFile = path.join(dir, 'video.mp4');
      const posterFile = path.join(dir, 'poster.jpg');
      run('npx', ['wrangler', 'r2', 'object', 'get', `${bucket}/${row.media_key}`, '--file', videoFile, ...remoteFlag]);
      const at = extractPoster(videoFile, posterFile);
      const posterKey = posterKeyFor(row.media_key);
      run('npx', ['wrangler', 'r2', 'object', 'put', `${bucket}/${posterKey}`, '--file', posterFile, '--content-type', 'image/jpeg', ...remoteFlag]);
      const sql = `UPDATE stories SET poster_key = ${sqlString(posterKey)}
        WHERE id = ${sqlString(row.id)} AND user_id = ${sqlString(row.user_id)}`;
      run('npx', ['wrangler', 'd1', 'execute', database, ...remoteFlag, '--command', sql]);
      done += 1;
      console.log(`Backfilled ${row.id} at ${at}s -> ${posterKey}`);
    } catch (error) {
      failed.push({ id: row.id, error: error instanceof Error ? error.message : String(error) });
      console.error(`Failed ${row.id}: ${failed.at(-1).error}`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  console.log(`Backfill complete: ${done} updated, ${failed.length} failed.`);
  if (failed.length) process.exitCode = 1;
}

main();
