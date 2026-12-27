# Esogram gallery-dl fallback service

This service runs gallery-dl-rs (Rust), gallery-dl and Instaloader in a separate Docker runtime and exposes authenticated endpoints to the Esogram Cloudflare Worker. SerpApi remains the primary profile-discovery provider and Apify remains the preferred full-media resolver. This service tries the independent gallery-dl-rs native extractor first, then gallery-dl, then Instaloader. The Rust extractor is anonymous by default; it only receives the service's existing Instagram cookies when `GALLERY_DL_RS_USE_COOKIES=true` is explicitly set. If the service
cannot return media, the Worker still retains SerpApi's profile/post metadata as
the final lightweight source.

## Deploy the service

Deploy this folder to a host that supports Docker, HTTPS, and outbound HTTPS
requests. A free Docker host may sleep when idle, impose usage limits, or have
unreliable outbound access; the first import can therefore be slower and Instagram
may still block automated requests.

Set these environment variables on the host:

- `GALLERY_DL_TOKEN`: a long random secret shared with the Esogram Worker.
- `PORT`: `8080` (the default).
- `GALLERY_DL_COOKIES` (optional): authorized Instagram session cookies for a
  public profile you own or have permission to import. Use a cookie header
  string (`sessionid=...; csrftoken=...`) or a JSON object/array. This is sent
  only to Instagram, never logged, and must not be committed.
- `GALLERY_DL_CONFIG` (optional): path to a gallery-dl config file, when the
  host provides one.
- `GALLERY_DL_RS_USE_COOKIES` (optional, default `false`): explicitly opt the Rust
  extractor into the existing authorized cookie session. Anonymous extraction is
  attempted by default to avoid exposing your personal session to a new provider.
- `GALLERY_DL_RS_CONFIG` (optional): native gallery-dl-rs configuration file.
- `GALLERY_DL_RS_TIMEOUT_SECONDS` (optional): Rust extraction timeout; defaults to
  `GALLERY_DL_TIMEOUT_SECONDS` or `150`.
- `GALLERY_DL_TIMEOUT_SECONDS`: extraction timeout, default `150`.
- `GALLERY_DL_PROFILE_TIMEOUT_SECONDS`: profile metadata timeout, default `20`.

The host must expose the service over HTTPS. Do not expose it without the bearer
token. The service URL should be the origin only, for example
`https://your-gallery-dl-host.example`.

Then set these two secrets on the Esogram API Worker (Cloudflare Dashboard →
Workers & Pages → `esogram-api` → Settings → Variables and Secrets):

- `GALLERY_DL_URL`: the HTTPS origin of the deployed service.
- `GALLERY_DL_TOKEN`: the exact same token used by the container.

Never put this token in Expo environment variables, the mobile app, or Git.

## Deployment branch

The Render service `esogram-instagram-extractor` deploys from `main`.
Keep extractor changes on `main` so Render never runs old extractor code.

## Local development

From this directory:

```sh
docker build -t esogram-gallery-dl .
docker run --rm -p 8080:8080 \
  -e GALLERY_DL_TOKEN='replace-with-a-long-random-secret' \
  esogram-gallery-dl
python -m unittest -v
```

Check `GET /healthz` to confirm the service is running. It reports the enabled
providers and booleans for cookies/config without exposing any secret value. The
Docker build compiles gallery-dl-rs from its upstream GitHub source before copying
the binary into the Python runtime.

## Optional Instagram session

Instagram may restrict unauthenticated automated access. If a permitted account
session is required, mount a gallery-dl configuration file into the container and
set `GALLERY_DL_CONFIG` to its path. Keep cookies private, rotate them when needed,
and only import profiles/media you own or have permission to use. Do not commit
cookie files.

## API

All POST endpoints require `Authorization: Bearer <GALLERY_DL_TOKEN>`.
`GET /healthz` is public and returns no secret values.

- `POST /profile` is used when SerpApi is unavailable and returns a profile summary
  plus media posts.
- `POST /extract` is used as the Apify media fallback and returns normalized posts.
- `POST /stories` returns live 24h Instagram stories as `{ stories, count, provider }`.
- `POST /highlights` returns Instagram highlights as `{ highlights, count, provider }`.

Request body:

```json
{"username":"public_profile","limit":100}
```

The service does not bypass Instagram login, rate limits, privacy settings, or access
controls. A provider failure triggers the next provider automatically. If both
providers fail, the service returns an error; the Worker can still use the SerpApi
profile/post metadata already fetched for the import, and the next scheduled sync
can retry. A private or deleted profile is not made accessible by rotating providers.
