#!/usr/bin/env node
/** Read-only safeguards for work against the canonical Esogram repository. */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const args = new Set(process.argv.slice(2));
const allowed = new Set(['--offline', '--allow-dirty', '--ci']);
if ([...args].some((arg) => !allowed.has(arg))) {
  console.error('Unknown option. Supported: --offline, --allow-dirty, --ci.');
  process.exit(2);
}
const ci = args.has('--ci');
const offline = args.has('--offline');
function git(...cmd) {
  try {
    return execFileSync('git', cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }).trim();
  } catch {
    throw new Error(`Git could not complete ${cmd[0]}. Check repository access and try again.`);
  }
}
function requireCondition(ok, message) { if (!ok) throw new Error(message); }
function isEnvironmentFile(path) {
  const name = path.split('/').at(-1) ?? '';
  return (name === '.env' || name.startsWith('.env.')) && name !== '.env.example';
}
try {
  const root = git('rev-parse', '--show-toplevel');
  process.chdir(root);
  const origin = git('remote', 'get-url', 'origin');
  requireCondition(/^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)davidelvisaghamomwan-a11y\/esogram(?:\.git)?\/?$/i.test(origin),
    'Origin is not the canonical Esogram repository. Check the remote without sharing credentials.');

  let branch;
  if (ci) {
    requireCondition(process.env.GITHUB_EVENT_NAME === 'pull_request' && process.env.GITHUB_BASE_REF === 'main' && Boolean(process.env.GITHUB_HEAD_REF),
      'CI mode requires a pull request targeting main.');
    branch = process.env.GITHUB_HEAD_REF;
  } else {
    branch = git('symbolic-ref', '--quiet', '--short', 'HEAD');
  }
  requireCondition(branch !== 'main', 'Create a feature branch before making changes.');
  requireCondition(!git('diff', '--name-only', '--diff-filter=U'), 'Resolve merge conflicts before continuing.');
  const staged = git('diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z').split('\0').filter(Boolean);
  requireCondition(!staged.some(isEnvironmentFile), 'A local environment file is staged. Remove it from the index before continuing.');
  const status = git('status', '--porcelain', '--untracked-files=normal');
  requireCondition(args.has('--allow-dirty') || !status, 'Working tree has changes. Preserve or commit them before starting; use --allow-dirty only to review existing work.');

  const tracked = git('ls-files', '-t', '-z').split('\0').filter(Boolean);
  requireCondition(!tracked.some((entry) => entry.startsWith('S ')), 'Sparse checkout omits tracked files. Restore the full tree before using this workflow.');
  requireCondition(!tracked.some((entry) => !existsSync(resolve(root, entry.slice(2)))),
    'Some tracked files are missing from the working tree. Restore them before continuing.');
  for (const path of ['AGENTS.md', 'app.json', 'package.json', 'worker/src/index.js', 'integrations/gemini-web-client/package.json', 'integrations/gemini-web-client/src/main.tsx']) {
    requireCondition(existsSync(resolve(root, path)), 'The complete Esogram project structure is not present.');
    git('ls-files', '--error-unmatch', path);
  }
  let base;
  if (offline) {
    base = git('rev-parse', '--verify', 'refs/remotes/origin/main');
  } else {
    git('fetch', '--no-tags', 'origin', 'main');
    base = git('rev-parse', '--verify', 'FETCH_HEAD');
  }
  try { git('merge-base', '--is-ancestor', base, 'HEAD'); }
  catch { throw new Error('The feature branch is behind main or has diverged. Merge or rebase after preserving your work and resolve conflicts.'); }
  const changed = git('diff', '--name-only', '--diff-filter=ACMR', '-z', `${base}...HEAD`).split('\0').filter(Boolean);
  requireCondition(!changed.some(isEnvironmentFile), 'This feature branch adds or modifies a local environment file. Remove it from the branch.');
  console.log('Canonical origin, feature branch, project structure, and merge ancestry verified.');
  if (offline) console.log('Offline mode: remote freshness was not verified.');
  else console.log('Fetched main and confirmed it is included in the feature branch.');
  if (status) console.log('Working tree contains changes; they were not modified.');
} catch (error) {
  console.error(`Sync preflight failed: ${error instanceof Error ? error.message : 'Unknown error.'}`);
  process.exitCode = 1;
}
