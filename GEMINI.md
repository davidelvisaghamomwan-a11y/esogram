<!-- coderabbit-ai-generated:v1 -->

# Esogram agent context

The canonical repository is `davidelvisaghamomwan-a11y/esogram`; its default branch is `main`. Read the root `AGENTS.md`, applicable repository instructions, and the relevant source files before editing.

The Expo Android/iOS application and Cloudflare Worker live at the repository root. The imported Gemini React/Vite web client lives in `integrations/gemini-web-client/`. Keep both in this repository. Do not replace the root application or its configuration with the Vite client, and do not treat the separate `Gemini` repository as canonical.

Before editing, preserve any existing work, fetch `origin/main`, create a feature branch, and run `node scripts/gemini-sync-preflight.mjs` from the repository root. If the check finds a stale branch or conflicts, resolve them without resetting unrelated work. Review the diff and run checks appropriate to the changed project before pushing a feature branch and proposing a pull request to `main`.

Do not commit local environment files, API keys, signing material, or private credentials. Use the service's secret manager or authorized repository secrets where needed.

AI Studio may not automatically load this file: explicitly ask the agent to read it and inspect the relevant repository tree. See `docs/gemini-sync.md` for the connection and verification workflow.
