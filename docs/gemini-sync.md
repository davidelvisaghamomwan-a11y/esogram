<!-- coderabbit-ai-generated:v1 -->

# Gemini and Esogram synchronization

Esogram is the source of truth: `https://github.com/davidelvisaghamomwan-a11y/esogram`, default branch `main`. The Gemini-generated web client is `integrations/gemini-web-client/`; the root Expo app and Worker remain independent projects in the same repository.

## Connect and verify

1. Open the intended AI Studio app. In **Settings → GitHub**, link the existing Esogram repository, or import that repository in Build mode. Confirm the displayed owner and repository before syncing. Google's [AI Studio documentation](https://aistudio.google.com/docs/aistudio-build-mode#github-integration) describes linking, pulling, pushing and conflict resolution.
2. Pull the latest code. Ask the agent to read `GEMINI.md`, `AGENTS.md`, the root project layout and the web client directory. Verify what AI Studio actually loaded; this file alone does not grant access or prove the agent saw the full tree.
3. Work on a dedicated feature branch. If AI Studio cannot select the desired branch or safely load the monorepo, use a local clone of Esogram, import only the intended reviewed changes into that branch, and push it. Do not create a new repository or overwrite `main`.
4. From the repository root, run:

   ```sh
   node scripts/gemini-sync-preflight.mjs
   ```

   <!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:24e687a917b4fa61368ac50f3894e7abaf2a8880db98230e7947c2944815ac36 -->

The check fetches `main` without merging, checks the canonical remote, a feature branch, tracked files, unresolved conflicts, staged and branch-added or modified environment-file names, and whether the fetched `main` is an ancestor.

<!-- /coderabbit-ai-generated:v1 --> It does not inspect credentials or change your work. Preserve local changes before updating a stale branch; resolve conflicts deliberately and rerun the check. `--allow-dirty` is for reviewing existing uncommitted changes, not for discarding them. `--offline` checks the last local tracking ref and cannot establish remote freshness.
5. Run the affected project's checks and review `git diff`. Push the feature branch and open a pull request targeting `main`. The read-only **Esogram sync preflight** PR workflow checks the branch, project structure, conflicts, ancestry and added or modified environment-file names. It does not configure branch protection or prove AI Studio's identity or permissions.

The standalone `Gemini` repository is not automatically synchronized by this workflow. Compare its current files before importing or removing anything. Do not delete it without verifying unique work and obtaining the appropriate authorization.

Keep real keys in the platform's secret manager or authorized GitHub secrets. Never place them in browser code, commits, logs, screenshots or environment examples. Firebase web configuration is public configuration; Firebase private credentials, Cloudflare tokens and Gemini keys are secrets.
