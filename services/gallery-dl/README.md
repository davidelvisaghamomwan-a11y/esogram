# Esogram gallery-dl fallback service

This service runs gallery-dl outside Cloudflare Workers and exposes one authenticated
endpoint for the Esogram Worker. It is an optional third Instagram media resolver;
SerpApi remains the profile/post discovery provider and Apify remains the preferred
full-media provider.

## Run locally

```sh
docker build -t esogram-gallery-dl .
docker run --rm -p 8080:8080 \
  -e GALLERY_DL_TOKEN='replace-with-a-long-random-secret' \
  esogram-gallery-dl
```

Check `GET /healthz`, then configure the Worker with:

```sh
npx wrangler secret put GALLERY_DL_URL
# Set to the public HTTPS origin of this service, e.g. https://gallery-dl.example.com
npx wrangler secret put GALLERY_DL_TOKEN
# Use exactly the same long random secret as GALLERY_DL_TOKEN in the container
```

The service URL must be HTTPS in production. Keep the token secret on both sides;
never put it in the Expo app or commit it to Git.

## Optional Instagram session

Instagram may restrict unauthenticated automated access. If a permitted account
session is required, mount a gallery-dl configuration file into the container and
set `GALLERY_DL_CONFIG` to its path. Keep cookies private, rotate them when needed,
and only import profiles/media you own or have permission to use. Do not commit
cookie files.

## API

`POST /profile` is used when SerpApi is unavailable and returns a profile summary plus\nmedia posts. `POST /extract` is used as the Apify media fallback. Both require\n`Authorization: Bearer <GALLERY_DL_TOKEN>`:

```json
{"username":"public_profile","limit":100}
```

Returns `{ "items": [...], "count": n, "provider": "gallery-dl" }`. Each item is
normalized to the media fields consumed by Esogram's existing importer. The service
does not bypass Instagram login, rate limits, privacy settings, or access controls.
If Instagram blocks the request, it returns an error and Esogram retains the
existing unavailable-media reporting/retry behavior.

## Deployment note

Deploy this folder as a small private container service on a host that supports
Docker and outbound HTTPS. Do not deploy the Python process as a Cloudflare Worker:
Workers cannot execute this subprocess. Put the service behind HTTPS and restrict
access with the shared bearer token.
