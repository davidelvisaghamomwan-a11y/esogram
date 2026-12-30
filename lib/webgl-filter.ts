/**
 * WebGL2-accelerated filter pipeline.
 * Applies filter params and beauty effects via GPU shaders.
 */
import type { FilterParams } from './filters';

// Vertex shader - positions the quad
const VERTEX_SHADER = `
  attribute vec2 aPosition;
  varying vec2 vUv;
  void main() {
    vUv = aPosition * 0.5 + 0.5;
    gl_Position = vec4(aPosition, 0.0, 1.0);
  }
`;

// Fragment shader - applies filters and beauty effects
const FRAGMENT_SHADER = `
  precision mediump float;
  varying vec2 vUv;
  
  uniform sampler2D uTexture;
  uniform vec2 uResolution;
  
  // Filter params
  uniform float uBrightness;
  uniform float uContrast;
  uniform float uSaturation;
  uniform float uWarmth;
  uniform float uVignette;
  uniform float uFade;
  uniform float uSepia;
  uniform float uGrayscale;
  uniform vec3 uTintColor;
  uniform float uTintIntensity;
  
  // Beauty params
  uniform float uSkinSmoothness;
  uniform float uWhitening;
  uniform float uEyeEnlargement;
  uniform float uFaceSlimming;
  
  // Face bounds (normalized 0-1)
  uniform vec4 uFaceBounds; // x, y, width, height
  uniform float uHasFace;
  
  vec3 adjustBrightness(vec3 color, float amount) {
    return color + amount;
  }
  
  vec3 adjustContrast(vec3 color, float amount) {
    return vec3(0.5) + (color - vec3(0.5)) * amount;
  }
  
  vec3 adjustSaturation(vec3 color, float amount) {
    float gray = dot(color, vec3(0.299, 0.587, 0.114));
    return mix(vec3(gray), color, amount);
  }
  
  vec3 adjustWarmth(vec3 color, float amount) {
    if (amount > 0.0) {
      color.r += amount * 0.1;
      color.g += amount * 0.02;
      color.b -= amount * 0.1;
    } else {
      color.r -= abs(amount) * 0.1;
      color.g -= abs(amount) * 0.02;
      color.b += abs(amount) * 0.1;
    }
    return color;
  }
  
  vec3 applySepia(vec3 color, float amount) {
    vec3 sepia = vec3(
      dot(color, vec3(0.393, 0.769, 0.189)),
      dot(color, vec3(0.349, 0.686, 0.168)),
      dot(color, vec3(0.272, 0.534, 0.131))
    );
    return mix(color, sepia, amount);
  }
  
  vec3 applyGrayscale(vec3 color, float amount) {
    float gray = dot(color, vec3(0.299, 0.587, 0.114));
    return mix(color, vec3(gray), amount);
  }
  
  vec3 applyFade(vec3 color, float amount) {
    return mix(color, vec3(1.0), amount * 0.3);
  }
  
  vec3 applyTint(vec3 color, vec3 tint, float intensity) {
    return mix(color, tint, intensity);
  }
  
  float applyVignette(vec2 uv, float amount) {
    vec2 center = uv - 0.5;
    float dist = length(center);
    return 1.0 - smoothstep(0.3, 0.8, dist) * amount;
  }
  
  // Skin smoothing - Gaussian blur approximation
  vec3 smoothSkin(vec3 color, vec2 uv, float amount) {
    if (amount < 0.01) return color;
    
    vec2 texel = 1.0 / uResolution;
    vec3 result = vec3(0.0);
    float weight = 0.0;
    
    // 5x5 Gaussian kernel
    for (int x = -2; x <= 2; x++) {
      for (int y = -2; y <= 2; y++) {
        float w = exp(-float(x*x + y*y) / 8.0);
        result += texture2D(uTexture, uv + vec2(float(x), float(y)) * texel * (1.0 + amount * 2.0)).rgb * w;
        weight += w;
      }
    }
    
    vec3 blurred = result / weight;
    return mix(color, blurred, amount);
  }
  
  // Whitening - brighten midtones
  vec3 whitenSkin(vec3 color, float amount) {
    if (amount < 0.01) return color;
    
    // Brighten midtones more than highlights/shadows
    vec3 brightened = color + vec3(amount * 0.15);
    
    // Reduce saturation slightly for skin-like appearance
    float gray = dot(brightened, vec3(0.299, 0.587, 0.114));
    brightened = mix(vec3(gray), brightened, 1.0 - amount * 0.2);
    
    return mix(color, brightened, amount);
  }
  
  // Check if pixel is within face bounds
  bool isInFace(vec2 uv) {
    if (uHasFace < 0.5) return false;
    return uv.x >= uFaceBounds.x && uv.x <= uFaceBounds.x + uFaceBounds.z &&
           uv.y >= uFaceBounds.y && uv.y <= uFaceBounds.y + uFaceBounds.w;
  }
  
  void main() {
    vec4 texColor = texture2D(uTexture, vUv);
    vec3 color = texColor.rgb;
    
    bool inFace = isInFace(vUv);
    
    // Apply basic filters (entire image)
    color = adjustBrightness(color, uBrightness - 1.0);
    color = adjustContrast(color, uContrast);
    color = adjustSaturation(color, uSaturation);
    color = adjustWarmth(color, uWarmth);
    color = applySepia(color, uSepia);
    color = applyGrayscale(color, uGrayscale);
    color = applyFade(color, uFade);
    color = applyTint(color, uTintColor, uTintIntensity);
    
    // Apply beauty effects (face region only)
    if (inFace) {
      color = smoothSkin(color, vUv, uSkinSmoothness);
      color = whitenSkin(color, uWhitening);
    }
    
    // Apply vignette
    float vignette = applyVignette(vUv, uVignette);
    color *= vignette;
    
    gl_FragColor = vec4(color, texColor.a);
  }
`;

export interface WebGLFilterContext {
  gl: WebGL2RenderingContext;
  program: WebGLProgram;
  uniforms: Record<string, WebGLUniformLocation>;
  canvas: HTMLCanvasElement;
}

/**
 * Initialize WebGL2 context and compile shaders.
 */
export function initWebGLFilter(canvas: HTMLCanvasElement): WebGLFilterContext | null {
  const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true });
  if (!gl) return null;

  // Compile shaders
  const vertexShader = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
  const fragmentShader = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
  if (!vertexShader || !fragmentShader) return null;

  // Create program
  const program = gl.createProgram();
  if (!program) return null;
  
  gl.attachShader(program, vertexShader);
  gl.attachShader(program, fragmentShader);
  gl.linkProgram(program);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error('Program link error:', gl.getProgramInfoLog(program));
    return null;
  }

  gl.useProgram(program);

  // Create quad (two triangles)
  const positions = new Float32Array([
    -1, -1,  1, -1,  -1, 1,
    -1,  1,  1, -1,   1, 1,
  ]);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);

  const aPosition = gl.getAttribLocation(program, 'aPosition');
  gl.enableVertexAttribArray(aPosition);
  gl.vertexAttribPointer(aPosition, 2, gl.FLOAT, false, 0, 0);

  // Get uniform locations
  const uniforms: Record<string, WebGLUniformLocation> = {};
  const uniformNames = [
    'uTexture', 'uResolution',
    'uBrightness', 'uContrast', 'uSaturation', 'uWarmth',
    'uVignette', 'uFade', 'uSepia', 'uGrayscale',
    'uTintColor', 'uTintIntensity',
    'uSkinSmoothness', 'uWhitening', 'uEyeEnlargement', 'uFaceSlimming',
    'uFaceBounds', 'uHasFace',
  ];
  
  for (const name of uniformNames) {
    const loc = gl.getUniformLocation(program, name);
    if (loc) uniforms[name] = loc;
  }

  return { gl, program, uniforms, canvas };
}

function compileShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  
  gl.shaderSource(shader, source);
  gl.compileShader(shader);

  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.error('Shader compile error:', gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }

  return shader;
}

/**
 * Apply filter to an image using WebGL.
 */
export function applyFilterWithWebGL(
  ctx: WebGLFilterContext,
  image: HTMLImageElement | HTMLCanvasElement,
  params: FilterParams,
  faceBounds?: { x: number; y: number; width: number; height: number }
): void {
  const { gl, uniforms, canvas } = ctx;

  // Set canvas size
  canvas.width = image.width;
  canvas.height = image.height;
  gl.viewport(0, 0, canvas.width, canvas.height);

  // Create texture from image
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  // Set filter uniforms
  gl.uniform1i(uniforms.uTexture, 0);
  gl.uniform2f(uniforms.uResolution, canvas.width, canvas.height);
  
  gl.uniform1f(uniforms.uBrightness, params.brightness);
  gl.uniform1f(uniforms.uContrast, params.contrast);
  gl.uniform1f(uniforms.uSaturation, params.saturation);
  gl.uniform1f(uniforms.uWarmth, params.warmth);
  gl.uniform1f(uniforms.uVignette, params.vignette);
  gl.uniform1f(uniforms.uFade, params.fade);
  gl.uniform1f(uniforms.uSepia, params.sepia);
  gl.uniform1f(uniforms.uGrayscale, params.grayscale);
  
  // Convert hex tint to RGB
  const tintColor = hexToRgb(params.tintColor);
  gl.uniform3f(uniforms.uTintColor, tintColor[0], tintColor[1], tintColor[2]);
  gl.uniform1f(uniforms.uTintIntensity, params.tintIntensity);

  // Set beauty uniforms
  gl.uniform1f(uniforms.uSkinSmoothness, params.skinSmoothness);
  gl.uniform1f(uniforms.uWhitening, params.whitening);
  gl.uniform1f(uniforms.uEyeEnlargement, params.eyeEnlargement);
  gl.uniform1f(uniforms.uFaceSlimming, params.faceSlimming);

  // Set face bounds
  if (faceBounds) {
    gl.uniform4f(uniforms.uFaceBounds, faceBounds.x, faceBounds.y, faceBounds.width, faceBounds.height);
    gl.uniform1f(uniforms.uHasFace, 1.0);
  } else {
    gl.uniform1f(uniforms.uHasFace, 0.0);
  }

  // Draw
  gl.drawArrays(gl.TRIANGLES, 0, 6);

  // Cleanup
  gl.deleteTexture(texture);
}

function hexToRgb(hex: string): [number, number, number] {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return result
    ? [
        parseInt(result[1], 16) / 255,
        parseInt(result[2], 16) / 255,
        parseInt(result[3], 16) / 255,
      ]
    : [1, 1, 1];
}