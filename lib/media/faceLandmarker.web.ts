import type { FaceEffectId, NormalizedFacePoint } from './faceEffectOptions';

export {
  FACE_EFFECT_OPTIONS,
  type FaceEffectId,
  type FaceEffectOption,
  type NormalizedFacePoint,
} from './faceEffectOptions';

export const isFaceEffectsSupported = true;

const MEDIAPIPE_ESM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/+esm';
const WASM_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm';
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

type MediaPipeLandmarker = {
  detect: (source: HTMLImageElement | HTMLCanvasElement | HTMLVideoElement) => {
    faceLandmarks?: NormalizedFacePoint[][];
  };
};

let landmarkerPromise: Promise<MediaPipeLandmarker> | null = null;

// Load via runtime import() so Metro does not try to statically bundle
// @mediapipe/tasks-vision's dynamic import(t.toString()) call.
const dynamicImport = new Function('url', 'return import(url)') as (url: string) => Promise<{
  FaceLandmarker: {
    createFromOptions: (
      vision: unknown,
      options: Record<string, unknown>,
    ) => Promise<MediaPipeLandmarker>;
  };
  FilesetResolver: {
    forVisionTasks: (basePath: string) => Promise<unknown>;
  };
}>;

export async function loadFaceLandmarker(): Promise<MediaPipeLandmarker> {
  if (!landmarkerPromise) {
    landmarkerPromise = (async () => {
      const { FaceLandmarker, FilesetResolver } = await dynamicImport(MEDIAPIPE_ESM_URL);
      const vision = await FilesetResolver.forVisionTasks(WASM_CDN);
      try {
        return await FaceLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: MODEL_URL,
            delegate: 'GPU',
          },
          runningMode: 'IMAGE',
          numFaces: 2,
        });
      } catch {
        // Backup mode: fall back to CPU when GPU/WebGL is unavailable on mobile browsers.
        return await FaceLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: MODEL_URL,
            delegate: 'CPU',
          },
          runningMode: 'IMAGE',
          numFaces: 2,
        });
      }
    })().catch((err) => {
      landmarkerPromise = null;
      throw err;
    });
  }
  return landmarkerPromise;
}

export async function detectFaceLandmarksFromImage(
  source: HTMLImageElement | HTMLCanvasElement | HTMLVideoElement,
): Promise<NormalizedFacePoint[][]> {
  const landmarker = await loadFaceLandmarker();
  const result = landmarker.detect(source);
  return (result.faceLandmarks ?? []) as NormalizedFacePoint[][];
}

// MediaPipe FaceMesh landmark indices
const OUTER_LIPS = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185];
const LEFT_EYE_CENTER = 468;
const RIGHT_EYE_CENTER = 473;
const LEFT_EYE_OUTER = 33;
const LEFT_EYE_INNER = 133;
const RIGHT_EYE_INNER = 362;
const RIGHT_EYE_OUTER = 263;
const LEFT_CHEEK = 234;
const RIGHT_CHEEK = 454;
const NOSE_TIP = 1;
const FOREHEAD_TOP = 10;

function pt(face: NormalizedFacePoint[], idx: number, w: number, h: number) {
  const p = face[idx] ?? face[0];
  return { x: p.x * w, y: p.y * h };
}

function drawRadialWarp(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  cx: number,
  cy: number,
  radius: number,
  zoom: number,
) {
  if (radius <= 2 || zoom <= 1.01) return;
  const r = Math.round(radius);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.drawImage(
    source,
    cx - r / zoom,
    cy - r / zoom,
    (r * 2) / zoom,
    (r * 2) / zoom,
    cx - r,
    cy - r,
    r * 2,
    r * 2,
  );
  ctx.restore();
}

export function drawFaceEffect(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  faces: NormalizedFacePoint[][],
  effect: FaceEffectId,
  strength: number,
  width: number,
  height: number,
): void {
  const t = Math.max(0, Math.min(1, strength / 100));
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(source, 0, 0, width, height);

  if (effect === 'none' || t <= 0 || !faces.length) return;

  for (const face of faces) {
    if (effect === 'lipTint') {
      ctx.save();
      ctx.beginPath();
      OUTER_LIPS.forEach((idx, i) => {
        const p = pt(face, idx, width, height);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.closePath();
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = `rgba(214, 48, 86, ${0.65 * t})`;
      ctx.fill();
      ctx.restore();
    } else if (effect === 'blush') {
      const cheeks = [pt(face, 117, width, height), pt(face, 346, width, height)];
      const faceWidth = Math.hypot(
        pt(face, RIGHT_CHEEK, width, height).x - pt(face, LEFT_CHEEK, width, height).x,
        pt(face, RIGHT_CHEEK, width, height).y - pt(face, LEFT_CHEEK, width, height).y,
      );
      const r = Math.max(12, faceWidth * 0.16);
      for (const c of cheeks) {
        const g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, r);
        g.addColorStop(0, `rgba(244, 114, 148, ${0.48 * t})`);
        g.addColorStop(1, 'rgba(244, 114, 148, 0)');
        ctx.save();
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    } else if (effect === 'sunglasses') {
      const l = pt(face, LEFT_EYE_OUTER, width, height);
      const r = pt(face, RIGHT_EYE_OUTER, width, height);
      const cx = (l.x + r.x) / 2;
      const cy = (l.y + r.y) / 2;
      const span = Math.hypot(r.x - l.x, r.y - l.y);
      const angle = Math.atan2(r.y - l.y, r.x - l.x);
      const lensW = span * 0.5;
      const lensH = lensW * 0.62;
      const gap = span * 0.08;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      ctx.globalAlpha = 0.25 + 0.75 * t;
      ctx.fillStyle = 'rgba(18, 18, 22, 0.88)';
      ctx.strokeStyle = '#111114';
      ctx.lineWidth = Math.max(2, span * 0.03);
      // Left lens
      ctx.beginPath();
      ctx.roundRect(-gap / 2 - lensW, -lensH * 0.42, lensW, lensH, lensH * 0.28);
      ctx.fill();
      ctx.stroke();
      // Right lens
      ctx.beginPath();
      ctx.roundRect(gap / 2, -lensH * 0.42, lensW, lensH, lensH * 0.28);
      ctx.fill();
      ctx.stroke();
      // Bridge
      ctx.beginPath();
      ctx.moveTo(-gap / 2, -lensH * 0.1);
      ctx.lineTo(gap / 2, -lensH * 0.1);
      ctx.stroke();
      ctx.restore();
    } else if (effect === 'catEars') {
      const top = pt(face, FOREHEAD_TOP, width, height);
      const l = pt(face, LEFT_CHEEK, width, height);
      const r = pt(face, RIGHT_CHEEK, width, height);
      const span = Math.hypot(r.x - l.x, r.y - l.y);
      const angle = Math.atan2(r.y - l.y, r.x - l.x);
      const earSize = span * 0.34;

      ctx.save();
      ctx.translate(top.x, top.y - earSize * 0.1);
      ctx.rotate(angle);
      ctx.globalAlpha = 0.2 + 0.8 * t;
      for (const side of [-1, 1]) {
        const ex = side * span * 0.28;
        // Outer ear
        ctx.fillStyle = '#1f1f24';
        ctx.beginPath();
        ctx.moveTo(ex - side * earSize * 0.45, earSize * 0.2);
        ctx.lineTo(ex + side * earSize * 0.18, -earSize * 0.95);
        ctx.lineTo(ex + side * earSize * 0.45, earSize * 0.2);
        ctx.closePath();
        ctx.fill();
        // Inner pink ear
        ctx.fillStyle = '#f48fb1';
        ctx.beginPath();
        ctx.moveTo(ex - side * earSize * 0.24, earSize * 0.1);
        ctx.lineTo(ex + side * earSize * 0.12, -earSize * 0.62);
        ctx.lineTo(ex + side * earSize * 0.24, earSize * 0.1);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    } else if (effect === 'bigEyes') {
      const leftIris = face[LEFT_EYE_CENTER]
        ? pt(face, LEFT_EYE_CENTER, width, height)
        : {
            x: (pt(face, LEFT_EYE_OUTER, width, height).x + pt(face, LEFT_EYE_INNER, width, height).x) / 2,
            y: (pt(face, LEFT_EYE_OUTER, width, height).y + pt(face, LEFT_EYE_INNER, width, height).y) / 2,
          };
      const rightIris = face[RIGHT_EYE_CENTER]
        ? pt(face, RIGHT_EYE_CENTER, width, height)
        : {
            x: (pt(face, RIGHT_EYE_OUTER, width, height).x + pt(face, RIGHT_EYE_INNER, width, height).x) / 2,
            y: (pt(face, RIGHT_EYE_OUTER, width, height).y + pt(face, RIGHT_EYE_INNER, width, height).y) / 2,
          };
      const eyeSpan = Math.hypot(
        pt(face, LEFT_EYE_INNER, width, height).x - pt(face, LEFT_EYE_OUTER, width, height).x,
        pt(face, LEFT_EYE_INNER, width, height).y - pt(face, LEFT_EYE_OUTER, width, height).y,
      );
      const r = Math.max(12, eyeSpan * 0.85);
      const zoom = 1 + 0.55 * t;
      drawRadialWarp(ctx, source, leftIris.x, leftIris.y, r, zoom);
      drawRadialWarp(ctx, source, rightIris.x, rightIris.y, r, zoom);
    } else if (effect === 'fisheyeFace') {
      const nose = pt(face, NOSE_TIP, width, height);
      const faceWidth = Math.hypot(
        pt(face, RIGHT_CHEEK, width, height).x - pt(face, LEFT_CHEEK, width, height).x,
        pt(face, RIGHT_CHEEK, width, height).y - pt(face, LEFT_CHEEK, width, height).y,
      );
      const r = Math.max(24, faceWidth * 0.65);
      const zoom = 1 + 0.6 * t;
      drawRadialWarp(ctx, source, nose.x, nose.y, r, zoom);
    }
  }
}
