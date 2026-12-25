<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:7b1b6ce601129faeaafe3ac9e6cc3e3fd31f8ab2790e0c874eea3072b9b5e082 -->

# Gemini and Esogram synchronization

Esogram is the source of truth: `https://github.com/davidelvisaghamomwan-a11y/esogram`, default branch `main`. The Gemini-generated web client is `integrations/gemini-web-client/`; the root Expo app and Worker remain independent projects in the same repository.

## Project checks

The root Expo TypeScript configuration excludes the separate Vite client while retaining its existing exclusions. Check each project independently:

```sh
npx tsc --noEmit
npm run lint
cd integrations/gemini-web-client
npm ci --legacy-peer-deps --no-audit --no-fund
npm run lint
npm run build
npm audit --omit=dev --audit-level=high
```

The client lockfile pins the tested dependency graph. Its Vite and esbuild peer requirements currently conflict, so the install uses `--legacy-peer-deps`; this does not resolve that mismatch. The PR workflow runs the client typecheck, build and production dependency audit separately.

## Connect and verify

1. Open the intended AI Studio app. In **Settings → GitHub**, link the existing Esogram repository, or import that repository in Build mode. Confirm the displayed owner and repository before syncing. Google's [AI Studio documentation](https://aistudio.google.com/docs/aistudio-build-mode#github-integration) describes linking, pulling, pushing and conflict resolution.
2. Pull the latest code. Ask the agent to read `GEMINI.md`, `AGENTS.md`, the root project layout and the web client directory. Verify what AI Studio actually loaded; this file alone does not grant access or prove the agent saw the full tree.
3. Work on a dedicated feature branch. If AI Studio cannot select the desired branch or safely load the monorepo, use a local clone of Esogram, import only the intended reviewed changes into that branch, and push it. Do not create a new repository or overwrite `main`.
4. From the repository root, run `node scripts/gemini-sync-preflight.mjs`. The check fetches `main` without merging and checks the canonical remote, feature branch, tracked files, unresolved conflicts, staged and branch-added or modified environment-file names, and whether the fetched `main` is an ancestor. It does not reveal credentials or change your work. Preserve local changes before updating a stale branch; resolve conflicts deliberately and rerun the check. `--allow-dirty` is for reviewing existing uncommitted changes, not for discarding them. `--offline` checks the last local tracking ref and cannot establish remote freshness.
5. Run the affected project's checks and review `git diff`. Push the feature branch and open a pull request targeting `main`. The read-only **Esogram sync preflight** PR workflow checks the branch, project structure, conflicts, ancestry and added or modified environment-file names. It does not configure branch protection or prove AI Studio's identity or permissions.

The standalone `Gemini` repository is not automatically synchronized by this workflow. Compare its current files before importing or removing anything. Do not delete it without verifying unique work and obtaining the appropriate authorization.

Keep real keys in the platform's secret manager or authorized GitHub secrets. Never place them in browser code, commits, logs, screenshots or environment examples. Firebase web configuration is public configuration; Firebase private credentials, Cloudflare tokens and Gemini keys are secrets.


<!-- /coderabbit-ai-generated:v1 -->