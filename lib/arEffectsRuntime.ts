import { AR_RUNTIME_SCRIPT } from './arRuntimeSource';
import type { ArEffectManifest } from './arEffects';

/**
 * Build the self-contained WebView document for one downloaded AR effect.
 * Everything is inline so the effect works offline after the first download.
 */
export function buildArEffectsHtml(input: {
  manifest: ArEffectManifest;
  engineScript: string;
  engineNetwork: string;
  facing: 'front' | 'back';
}): string {
  const escapeScript = (text: string) => text.replace(/<\/script/gi, '<\\/script');
  const config = JSON.stringify({
    manifest: input.manifest,
    facing: input.facing === 'back' ? 'environment' : 'user',
  }).replace(/</g, '\\u003c');
  const network = escapeScript(input.engineNetwork);
  const engine = escapeScript(input.engineScript);
  const runtime = escapeScript(AR_RUNTIME_SCRIPT);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<style>
  html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: #000; }
  #ar-stage { position: relative; width: 100%; height: 100%; background: #000; overflow: hidden; }
  #ar-video { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
  #ar-canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; background: #000; }
  #jeeliz-canvas { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; left: -9999px; }
  #ar-status { position: absolute; left: 16px; right: 16px; bottom: 24%; display: flex; align-items: center; justify-content: center;
    padding: 12px 16px; border-radius: 22px; background: rgba(0,0,0,0.62); color: #fff; text-align: center;
    font: 600 14px -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif; z-index: 5; }
</style>
</head>
<body>
<div id="ar-stage">
  <video id="ar-video" autoplay muted playsinline></video>
  <canvas id="jeeliz-canvas" width="640" height="480"></canvas>
  <canvas id="ar-canvas" width="720" height="1280"></canvas>
  <div id="ar-status">Starting camera…</div>
</div>
<script>window.__AR_CONFIG__=${config};window.__AR_NN__=${network};</script>
<script>${engine}</script>
<script>${runtime}</script>
</body>
</html>`;
}
