# Gemini-generated Esogram web client

This is the Gemini-generated React/Vite web client imported into the main Esogram repository so the project can be discovered and maintained alongside the canonical app.

## Run locally

```bash
cd integrations/gemini-web-client
npm install
cp .env.example .env.local
npm run dev
```

The client reads Esogram data from `VITE_ESOGRAM_API_URL` (defaults to the production Cloudflare Worker URL in `src/lib/config.ts`). Firebase web sign-in is optional and uses the `VITE_FIREBASE_*` values in `.env.local`.

If Gemini API calls are enabled, configure `GEMINI_API_KEY` in the hosting/AI Studio secret manager. Never commit a real API key or Firebase private credentials.

## Sync rule

The canonical copy is this directory in `davidelvisaghamomwan-a11y/esogram`. Make future edits here, or import Gemini-generated changes into this directory, then commit/push them to Esogram. Do not treat the standalone `Gemini` repository as the production source of truth.

This is a separate web client; it does not replace the Expo Android/iOS application or the root Esogram package configuration.
