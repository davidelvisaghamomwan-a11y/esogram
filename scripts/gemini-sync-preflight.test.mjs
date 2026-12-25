import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const script = resolve('scripts/gemini-sync-preflight.mjs');
const origin = 'https://github.com/davidelvisaghamomwan-a11y/esogram.git';
function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), 'esogram-sync-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'Synthetic Test');
  git('config', 'user.email', 'synthetic@example.invalid');
  git('remote', 'add', 'origin', origin);
  for (const path of ['AGENTS.md', 'app.json', 'package.json', 'worker/src/index.js', 'integrations/gemini-web-client/package.json', 'integrations/gemini-web-client/src/main.tsx']) {
    mkdirSync(join(dir, path, '..'), { recursive: true });
    writeFileSync(join(dir, path), 'fixture\n');
  }
  git('add', '.');
  git('commit', '-qm', 'fixture');
  git('update-ref', 'refs/remotes/origin/main', git('rev-parse', 'HEAD'));
  git('checkout', '-qb', 'feature/test');
  const run = (...args) => spawnSync(process.execPath, [script, '--offline', ...args], { cwd: dir, encoding: 'utf8' });
  return { dir, git, run };
}

test('accepts a complete canonical feature branch and labels offline verification', t => {
  const { run } = setup(t);
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Offline mode: remote freshness was not verified/);
});

test('refuses dirty trees by default, staged environment files and missing tracked files', t => {
  const { dir, git, run } = setup(t);
  writeFileSync(join(dir, 'notes.txt'), 'change');
  assert.match(run().stderr, /Working tree has changes/);
  assert.equal(run('--allow-dirty').status, 0);
  writeFileSync(join(dir, '.env.local'), 'synthetic');
  git('add', '-f', '.env.local');
  assert.match(run('--allow-dirty').stderr, /environment file is staged/);
  git('reset', '-q', 'HEAD', '--', '.env.local');
  rmSync(join(dir, 'worker/src/index.js'));
  assert.match(run('--allow-dirty').stderr, /tracked files are missing/);
});

test('rejects main, stale branches and sparse checkouts', t => {
  const { git, run } = setup(t);
  git('checkout', '-q', 'main');
  assert.match(run().stderr, /feature branch/);
  git('commit', '--allow-empty', '-qm', 'advance main');
  git('update-ref', 'refs/remotes/origin/main', git('rev-parse', 'HEAD'));
  git('checkout', '-q', 'feature/test');
  assert.match(run().stderr, /behind main or has diverged/);
  git('update-ref', 'refs/remotes/origin/main', git('rev-parse', 'HEAD'));
  git('update-index', '--skip-worktree', 'app.json');
  assert.match(run().stderr, /Sparse checkout/);
});

test('rejects other remotes without echoing embedded credential text', t => {
  const { git, run } = setup(t);
  git('remote', 'set-url', 'origin', 'https://synthetic-marker@github.com/example/other.git');
  const result = run();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /not the canonical/);
  assert.doesNotMatch(result.stderr + result.stdout, /synthetic-marker/);
});

test('feature and PR checks reject committed environment files and accept their removal', t => {
  const { dir, git, run } = setup(t);
  const runCi = () => spawnSync(process.execPath, [script, '--offline', '--ci'], { cwd: dir, encoding: 'utf8',
    env: { ...process.env, GITHUB_EVENT_NAME: 'pull_request', GITHUB_BASE_REF: 'main', GITHUB_HEAD_REF: 'feature/test' } });
  writeFileSync(join(dir, '.env.local'), 'synthetic');
  git('add', '-f', '.env.local'); git('commit', '-qm', 'add fixture env');
  assert.match(run().stderr, /feature branch adds or modifies a local environment file/);
  assert.match(runCi().stderr, /feature branch adds or modifies a local environment file/);
  git('rm', '-q', '.env.local'); git('commit', '-qm', 'remove fixture env');
  assert.equal(runCi().status, 0);
});

test('refuses unresolved merge conflicts even when dirty work is allowed', t => {
  const { dir, git, run } = setup(t);
  writeFileSync(join(dir, 'app.json'), 'feature\n');
  git('add', 'app.json'); git('commit', '-qm', 'feature edit');
  git('checkout', '-q', 'main');
  writeFileSync(join(dir, 'app.json'), 'main\n');
  git('add', 'app.json'); git('commit', '-qm', 'main edit');
  git('checkout', '-q', 'feature/test');
  try { git('merge', 'main'); } catch { /* Expected conflict. */ }
  assert.match(run('--allow-dirty').stderr, /Resolve merge conflicts/);
});
