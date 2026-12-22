# Esogram gallery-dl fallback service

This service runs gallery-dl in a Cloudflare Container, outside the Esogram API
Worker's JavaScript runtime. SerpApi remains the primary profile/post provider and
Apify remains the preferred full-media resolver. gallery-dl takes over profile
discovery when SerpApi has no key or its quota is exhausted, and supplies media
when Apify is unavailable.

## Deployment

The repository's main Worker deployment workflow deploys this container as the
`esogram-gallery-dl` Worker whenever the changes are merged to `main`. It also
sets matching `GALLERY_DL_TOKEN` secrets on the container Worker and the Esogram
API Worker, and configures `GALLERY_DL_URL` on the API Worker. The service URL is:

`https://esogram-gallery-dl.davidelvisaghamomwan.workers.dev`

No separate Docker host or manual API key is required. The workflow derives a
stable service-specific token from the existing Cloudflare deployment credential;
the Cloudflare API token itself is never passed into the container.

## Local development

From this directory:

```sh
docker build -t esogram-gallery-dl .
docker run --rm -p 8080:8080 \
  -e GALLERY_DL_TOKEN='replace-with-a-long-random-secret' \
  esogram-gallery-dl
python -m unittest -v
```

Check `GET /healthz`. For local Worker integration, set `GALLERY_DL_URL` to the
local HTTPS tunnel origin and set the matching `GALLERY_DL_TOKEN` secret on the
Worker. Do not commit tokens or cookie files.

## Optional Instagram session

Instagram may restrict unauthenticated automated access. If a permitted account
session is required for a self-hosted test, mount a gallery-dl configuration file
into the container and set `GALLERY_DL_CONFIG` to its path. Keep cookies private,
rotate them when needed, and only import profiles/media you own or have permission
to use. Do not commit cookie files.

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
controls. If Instagram blocks the request, it returns an error and Esogram retains
the existing unavailable-media reporting/retry behavior.
