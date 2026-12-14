/**
 * Image generation for the assistant.
 *
 * Pixazo's gateway serves one image model per path. This build uses Stable
 * Diffusion 3.5 Large Turbo: one POST with the prompt, then, when the job is
 * queued, poll the status URL until the picture arrives.
 *
 *   POST https://gateway.pixazo.ai/stable-diffusion-3-5-large-turbo/v1/text-to-image
 *   Ocp-Apim-Subscription-Key: <key>
 *   { "prompt": "..." }  ->  { request_id, status, polling_url }  ->  output.media_url[0]
 *
 * The key comes from `EXPO_PUBLIC_PIXAZO_API_KEY` and is never written in a
 * file. Without the key the chat says the generator is not connected.
 */

const MODEL_URL =
  'https://gateway.pixazo.ai/stable-diffusion-3-5-large-turbo/v1/text-to-image';

const KEY = process.env.EXPO_PUBLIC_PIXAZO_API_KEY;

/** True when a key is present, so the UI can hide or explain the button. */
export const imageReady = Boolean(KEY);

/** A failure with a line the chat can show as it is. */
export class ImageError extends Error {
  readonly reason: 'no-key' | 'no-credit' | 'failed' | 'timeout';

  constructor(reason: 'no-key' | 'no-credit' | 'failed' | 'timeout', message: string) {
    super(message);
    this.name = 'ImageError';
    this.reason = reason;
  }
}

function headers(): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-cache',
    'Ocp-Apim-Subscription-Key': KEY ?? '',
  };
}

/** The first picture address in a response, wherever the model puts it. */
function pickUrl(data: unknown): string | undefined {
  if (!data || typeof data !== 'object') return undefined;
  const row = data as {
    url?: string;
    image_url?: string;
    images?: { url?: string }[];
    output?: { media_url?: string[]; media_urls?: string[] };
  };
  return (
    row.output?.media_url?.[0] ??
    row.output?.media_urls?.[0] ??
    row.image_url ??
    row.url ??
    row.images?.[0]?.url
  );
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Poll a queued job until it has a picture. */
async function poll(pollingUrl: string): Promise<string> {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    await wait(1500);
    const response = await fetch(pollingUrl, { headers: headers() });
    if (response.status === 402) {
      throw new ImageError('no-credit', 'The image service has no credit left.');
    }
    const data = (await response.json().catch(() => ({}))) as { status?: string; message?: string };
    const url = pickUrl(data);
    if (url) return url;
    if (data.status === 'FAILED' || data.status === 'ERROR') {
      throw new ImageError('failed', data.message || 'The picture failed to generate.');
    }
  }
  throw new ImageError('timeout', 'The picture took too long. Try again.');
}

/** One picture URL for a prompt. Throws an `ImageError` when it cannot. */
export async function generateAiImage(prompt: string): Promise<string> {
  if (!KEY) throw new ImageError('no-key', 'The image generator is not connected.');

  const response = await fetch(MODEL_URL, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ prompt }),
  });

  const data = (await response.json().catch(() => ({}))) as {
    polling_url?: string;
    message?: string;
    error?: string;
  };

  if (response.status === 402) {
    throw new ImageError('no-credit', 'The image service needs credit before it can draw.');
  }
  if (!response.ok) {
    throw new ImageError('failed', data.message || data.error || 'The image service did not answer.');
  }

  const url = pickUrl(data);
  if (url) return url;
  if (data.polling_url) return poll(data.polling_url);
  throw new ImageError('failed', 'The image service sent no picture.');
}
