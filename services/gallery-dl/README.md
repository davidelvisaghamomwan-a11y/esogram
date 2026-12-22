# Esogram gallery-dl fallback service

This service runs gallery-dl in a separate Python/Docker runtime and exposes
authenticated endpoints to the Esogram Cloudflare Worker. SerpApi remains the
primary Instagram profile/post provider and Apify remains the preferred full-media
resolver. The Worker tries SerpApi first for profile discovery, then Apify for full media.
This service tries gallery-dl and automatically falls through to Instaloader if
gallery-dl is blocked, unavailable, or returns no usable media. If the service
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

The host must expose the service over HTTPS. Do not expose it without the bearer
token. The service URL should be the origin only, for example
`https://your-gallery-dl-host.example`.

Then set these two secrets on the Esogram API Worker (Cloudflare Dashboard →
Workers & Pages → `esogram-api` → Settings → Variables and Secrets):

- `GALLERY_DL_URL`: the HTTPS origin of the deployed service.
- `GALLERY_DL_TOKEN`: the exact same token used by the container.

Never put this token in Expo environment variables, the mobile app, or Git.

## Local development

From this directory:

```sh
docker build -t esogram-gallery-dl .
docker run --rm -p 8080:8080 \
  -e GALLERY_DL_TOKEN='replace-with-a-long-random-secret' \
  esogram-gallery-dl
python -m unittest -v
```

Check `GET /healthz` to confirm the service is running.

## Optional Instagram session

Instagram may restrict unauthenticated automated access. If a permitted account
session is required, mount a gallery-dl configuration file into the container and
set `GALLERY_DL_CONFIG` to its path. Keep cookies private, rotate them when needed,
and only import profiles/media you own or have permission to use. Do not commit
cookie files.

## API

Both endpoints require `Authorization: Bearer <GALLERY_DL_TOKEN>`.

- `POST /profile` is used when SerpApi is unavailable and returns a profile summary
  plus media posts.
- `POST /extract` is used as the Apify media fallback and returns normalized posts.

Request body:

```json
{"username":"public_profile","limit":100}
```

The service does not bypass Instagram login, rate limits, privacy settings, or access
controls. A provider failure triggers the next provider automatically. If both
providers fail, the service returns an error; the Worker can still use the SerpApi
profile/post metadata already fetched for the import, and the next scheduled sync
can retry. A private or deleted profile is not made accessible by rotating providers.
