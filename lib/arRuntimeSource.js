/**
 * Browser runtime embedded in the AR camera WebView.
 *
 * It opens the camera with getUserMedia, runs the free Apache-2.0 Jeeliz
 * FaceFilter tracker (paused by us if the engine reports an error), draws the
 * camera frame plus an original procedural effect onto a 720x1280 canvas, and
 * captures JPEG photos or MP4/WebM video from that canvas.
 *
 * Keep this file plain browser JavaScript with no template literals so that it
 * can be embedded directly in the generated HTML document.
 */
export const AR_RUNTIME_SCRIPT = `
(function () {
  'use strict';
  var cfg = window.__AR_CONFIG__ || {};
  var manifest = cfg.manifest || {};
  var kind = manifest.kind || 'hearts';
  var style = manifest.style || 'pulse';
  var palette = Array.isArray(manifest.palette) && manifest.palette.length ? manifest.palette : ['#ff2d95', '#00e5ff', '#ffffff'];
  var video = document.getElementById('ar-video');
  var canvas = document.getElementById('ar-canvas');
  var statusEl = document.getElementById('ar-status');
  var ctx = canvas.getContext('2d');
  var W = canvas.width = 720;
  var H = canvas.height = 1280;
  var facing = cfg.facing === 'environment' ? 'environment' : 'user';
  var stream = null;
  var maxFaces = 4;
  var trackedFaces = [];
  var engineReady = false;
  var destroyed = false;
  var rafId = 0;
  var lastFrame = 0;
  var recording = null;
  var recordChunks = [];
  var recordStarted = 0;
  var recordMime = '';
  var switching = false;
  var maxRecordMs = Number(cfg.maxRecordMs) > 0 ? Number(cfg.maxRecordMs) : 60000;
  var mask3d = {
    enabled: kind === 'mask3d',
    renderer: null,
    scene: null,
    camera: null,
    root: null,
    canvas: null,
    leftWing: null,
    rightWing: null,
    leftFin: null,
    rightFin: null,
    ready: false,
    failed: false,
    hasTrack: false,
    lastFaceAt: 0,
    lastSmoothAt: 0,
    viewStartedAt: 0,
    sx: 0,
    sy: 0,
    ss: 0,
    srot: 0,
    syaw: 0,
    spitch: 0,
    smouth: 0
  };

  function post(message) {
    try {
      if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
        window.ReactNativeWebView.postMessage(JSON.stringify(message));
      } else if (window.parent && window.parent !== window) {
        window.parent.postMessage(message, '*');
      }
    } catch (e) { /* bridge closed */ }
  }
  function setStatus(text, hidden) {
    if (!statusEl) return;
    statusEl.textContent = text || '';
    statusEl.style.display = hidden ? 'none' : 'flex';
  }
  function stopStream() {
    if (stream) {
      try { stream.getTracks().forEach(function (track) { track.stop(); }); } catch (e) { /* ignore */ }
      stream = null;
    }
    try { video.srcObject = null; } catch (e) { /* ignore */ }
  }
  function destroyEngine() {
    engineReady = false;
    try { if (window.JEELIZFACEFILTER && window.JEELIZFACEFILTER.destroy) window.JEELIZFACEFILTER.destroy(); } catch (e) { /* ignore */ }
  }
  function disposeMask3d() {
    if (mask3d.root) {
      try {
        mask3d.root.traverse(function (node) {
          if (node.geometry && node.geometry.dispose) node.geometry.dispose();
          if (node.material) {
            if (Array.isArray(node.material)) node.material.forEach(function (mat) { if (mat.dispose) mat.dispose(); });
            else if (node.material.dispose) node.material.dispose();
          }
        });
      } catch (e) { /* ignore */ }
    }
    if (mask3d.renderer) {
      try { mask3d.renderer.dispose(); } catch (e) { /* ignore */ }
    }
    mask3d.renderer = null;
    mask3d.scene = null;
    mask3d.camera = null;
    mask3d.root = null;
    mask3d.canvas = null;
    mask3d.leftWing = null;
    mask3d.rightWing = null;
    mask3d.leftFin = null;
    mask3d.rightFin = null;
    mask3d.ready = false;
    mask3d.hasTrack = false;
    mask3d.lastFaceAt = 0;
    mask3d.lastSmoothAt = 0;
  }
  function mask3dFailed() {
    if (mask3d.failed) return;
    mask3d.failed = true;
    disposeMask3d();
    setStatus('The 3D mask could not load.', false);
    post({ type: 'error', code: 'mask3d_failed', message: 'The 3D mask could not load on this device.' });
  }
  function initMask3d() {
    if (!mask3d.enabled || mask3d.ready || mask3d.failed) return;
    mask3d.viewStartedAt = performance.now();
    var modelBase64 = window.__AR_MASK_GLB_BASE64__ || '';
    if (!window.THREE || !window.THREE.GLTFLoader || !modelBase64) {
      mask3dFailed();
      return;
    }
    try {
      var glCanvas = document.createElement('canvas');
      glCanvas.width = W;
      glCanvas.height = H;
      var renderer = new THREE.WebGLRenderer({
        canvas: glCanvas,
        alpha: true,
        antialias: true,
        premultipliedAlpha: true,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance'
      });
      renderer.setPixelRatio(1);
      renderer.setSize(W, H, false);
      renderer.setClearColor(0x000000, 0);
      if (THREE.sRGBEncoding !== undefined) renderer.outputEncoding = THREE.sRGBEncoding;
      if (THREE.ACESFilmicToneMapping !== undefined) {
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.12;
      }

      var scene = new THREE.Scene();
      var camera = new THREE.OrthographicCamera(-W / 2, W / 2, H / 2, -H / 2, -100, 100);
      camera.position.set(0, 0, 10);
      camera.lookAt(0, 0, 0);

      scene.add(new THREE.HemisphereLight(0xfff3d4, 0x2a1608, 1.25));
      var keyLight = new THREE.DirectionalLight(0xffe0a8, 2.15);
      keyLight.position.set(-2.2, 3.2, 4.5);
      scene.add(keyLight);
      var rimLight = new THREE.DirectionalLight(0xffb347, 1.15);
      rimLight.position.set(2.8, 1.0, -2.5);
      scene.add(rimLight);
      var fillLight = new THREE.PointLight(0xff8a2a, 1.45, 24);
      fillLight.position.set(0, -1.8, 4);
      scene.add(fillLight);

      var binary = atob(modelBase64);
      var bytes = new Uint8Array(binary.length);
      for (var i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);

      var loader = new THREE.GLTFLoader();
      loader.parse(bytes.buffer, '', function (gltf) {
        if (destroyed || mask3d.failed) return;
        try {
          var root = gltf.scene || (gltf.scenes && gltf.scenes[0]);
          if (!root) { mask3dFailed(); return; }
          root.traverse(function (node) {
            if (!node.isMesh) return;
            node.frustumCulled = false;
            if (node.material) {
              node.material.side = THREE.DoubleSide;
              node.material.vertexColors = Boolean(node.geometry && node.geometry.attributes && node.geometry.attributes.color);
              if (node.material.color && node.material.color.setHex) node.material.color.setHex(0xffffff);
              if (node.material.emissive && node.material.emissive.setHex) {
                node.material.emissive.setHex(0x2a1400);
                node.material.emissiveIntensity = 0.35;
              }
              if (node.material.metalness !== undefined) node.material.metalness = 0.28;
              if (node.material.roughness !== undefined) node.material.roughness = 0.42;
              node.material.needsUpdate = true;
            }
            if (node.name === 'LeftWing') mask3d.leftWing = node;
            else if (node.name === 'RightWing') mask3d.rightWing = node;
            else if (node.name === 'LeftFin') mask3d.leftFin = node;
            else if (node.name === 'RightFin') mask3d.rightFin = node;
          });
          scene.add(root);
          mask3d.renderer = renderer;
          mask3d.scene = scene;
          mask3d.camera = camera;
          mask3d.root = root;
          mask3d.canvas = glCanvas;
          mask3d.ready = true;
        } catch (e) {
          mask3dFailed();
        }
      }, function () { mask3dFailed(); });
    } catch (e) {
      mask3dFailed();
    }
  }
  function renderMask3d(face, mapped, t, now) {
    if (!mask3d.ready || !mask3d.renderer || !mask3d.root || !mask3d.scene || !mask3d.camera) return false;
    var hasTarget = false;
    var tFx = 0, tPy = 0, tFs = 0, tRot = 0, tYaw = 0, tPitch = 0, tMouth = 0;
    if (face) {
      var nx = clamp((face.x + 1) / 2, 0, 1);
      var ny = clamp((1 - face.y) / 2, 0, 1);
      var px = mapped.ox + nx * mapped.dw;
      var py = mapped.oy + ny * mapped.dh;
      tFx = facing === 'user' ? W - px : px;
      tPy = py;
      tFs = Math.max(70, (Number(face.s) || 0.35) * mapped.dw * 1.12);
      tRot = (facing === 'user' ? -1 : 1) * (Number(face.rz) || 0);
      tYaw = (facing === 'user' ? -1 : 1) * (Number(face.ry) || 0);
      tPitch = Number(face.rx) || 0;
      if (Array.isArray(face.expressions) && face.expressions.length) {
        tMouth = clamp(Number(face.expressions[0]) || 0, 0, 1);
      }
      hasTarget = true;
    } else if (!mask3d.hasTrack || now - mask3d.lastFaceAt > 500) {
      return false;
    }
    if (hasTarget) {
      var gap = now - mask3d.lastFaceAt;
      mask3d.lastFaceAt = now;
      if (!mask3d.hasTrack || gap > 500) {
        mask3d.sx = tFx;
        mask3d.sy = tPy;
        mask3d.ss = tFs;
        mask3d.srot = tRot;
        mask3d.syaw = tYaw;
        mask3d.spitch = tPitch;
        mask3d.smouth = tMouth;
        mask3d.hasTrack = true;
      } else {
        var dt = Math.max(0.001, Math.min(0.12, (now - mask3d.lastSmoothAt) / 1000));
        var k = 1 - Math.exp(-dt / 0.065);
        var kr = 1 - Math.exp(-dt / 0.075);
        var km = 1 - Math.exp(-dt / 0.11);
        mask3d.sx += (tFx - mask3d.sx) * k;
        mask3d.sy += (tPy - mask3d.sy) * k;
        mask3d.ss += (tFs - mask3d.ss) * k;
        mask3d.srot += (tRot - mask3d.srot) * kr;
        mask3d.syaw += (tYaw - mask3d.syaw) * kr;
        mask3d.spitch += (tPitch - mask3d.spitch) * kr;
        mask3d.smouth += (tMouth - mask3d.smouth) * km;
      }
      mask3d.lastSmoothAt = now;
    }
    var fs = mask3d.ss;
    var mouth = mask3d.smouth;
    var scale = Math.min(fs * 1.4, W * 0.675);
    var spread = 1 + mouth * 0.02;
    var flutter = Math.sin(t * 2.3) * 0.018;
    var root = mask3d.root;
    root.position.set(mask3d.sx - W / 2, H / 2 - mask3d.sy + fs * 0.18, 0);
    root.rotation.set(
      mask3d.spitch * 0.95 + Math.sin(t * 1.2) * 0.006,
      mask3d.syaw * 1.05,
      -mask3d.srot + Math.sin(t * 1.6) * 0.008
    );
    root.scale.set(scale * spread, scale * (1 + mouth * 0.012), scale);
    if (mask3d.leftWing) mask3d.leftWing.rotation.z = flutter + mouth * 0.04;
    if (mask3d.rightWing) mask3d.rightWing.rotation.z = -flutter - mouth * 0.04;
    if (mask3d.leftFin) mask3d.leftFin.rotation.z = -0.08 - mouth * 0.12 + Math.sin(t * 3.1) * 0.015;
    if (mask3d.rightFin) mask3d.rightFin.rotation.z = 0.08 + mouth * 0.12 - Math.sin(t * 3.1) * 0.015;
    mask3d.renderer.render(mask3d.scene, mask3d.camera);
    ctx.drawImage(mask3d.canvas, 0, 0, W, H);
    return true;
  }
  function cleanup() {
    if (destroyed) return;
    destroyed = true;
    if (rafId) cancelAnimationFrame(rafId);
    try { if (recording && recording.state !== 'inactive') recording.stop(); } catch (e) { /* ignore */ }
    recording = null;
    stopStream();
    disposeMask3d();
    destroyEngine();
  }
  window.addEventListener('pagehide', cleanup);
  window.addEventListener('beforeunload', cleanup);
  window.addEventListener('unload', cleanup);

  function cameraErrorText(error) {
    var name = error && error.name ? error.name : '';
    if (name === 'NotAllowedError' || name === 'SecurityError') return 'Camera permission was denied. Allow camera access and try again.';
    if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No usable camera was found on this device.';
    if (name === 'NotReadableError' || name === 'TrackStartError') return 'The camera is busy in another app. Close it and try again.';
    return 'Camera could not start in the effect view. Try the normal camera or restart Esogram.';
  }

  function isCameraBusy(error) {
    var name = error && error.name ? error.name : '';
    return name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError';
  }

  function stopMediaStream(mediaStream) {
    if (!mediaStream) return;
    try { mediaStream.getTracks().forEach(function (track) { track.stop(); }); } catch (e) { /* ignore */ }
  }

  async function requestCameraStream(desired, fallback) {
    try {
      return await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: desired, width: { ideal: 720 }, height: { ideal: 1280 } }
      });
    } catch (firstError) {
      if (isCameraBusy(firstError)) throw firstError;
      return await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: fallback, width: { ideal: 640 }, height: { ideal: 480 } }
      });
    }
  }

  async function openStream(nextFacing) {
    facing = nextFacing === 'environment' ? 'environment' : 'user';
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('This device WebView does not support camera access.');
    }
    stopStream();
    if (destroyed) return false;
    var desired = facing === 'environment' ? { exact: 'environment' } : 'user';
    var fallback = facing === 'environment' ? 'environment' : 'user';
    var delay = 250;
    var nextStream = null;
    for (var attempt = 0; attempt < 6; attempt += 1) {
      try {
        nextStream = await requestCameraStream(desired, fallback);
        break;
      } catch (error) {
        if (!isCameraBusy(error) || attempt === 5) throw error;
        setStatus('Starting camera…', false);
        await new Promise(function (resolve) { setTimeout(resolve, delay); });
        delay = Math.min(1000, delay + 200);
        if (destroyed) return false;
      }
    }
    if (destroyed) {
      stopMediaStream(nextStream);
      return false;
    }
    stream = nextStream;
    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    await new Promise(function (resolve) {
      if (video.readyState >= 2) { resolve(); return; }
      var done = false;
      function finish() { if (done) return; done = true; resolve(); }
      video.onloadedmetadata = finish;
      video.oncanplay = finish;
      setTimeout(finish, 1800);
    });
    if (destroyed) { stopStream(); return false; }
    try { await video.play(); } catch (e) { /* autoplay may already be running */ }
    await new Promise(function (resolve) { setTimeout(resolve, 180); });
    if (destroyed) { stopStream(); return false; }
    post({ type: 'camera', facing: facing });
    return true;
  }

  function initEngine() {
    if (!window.JEELIZFACEFILTER) {
      setStatus('Face tracker is not loaded.');
      post({ type: 'error', code: 'engine_missing', message: 'The face tracker engine did not load.' });
      return;
    }
    if (!window.__AR_NN__) {
      setStatus('Face model is not loaded.');
      post({ type: 'error', code: 'model_missing', message: 'The face tracking model did not load.' });
      return;
    }
    try {
      window.JEELIZFACEFILTER.init({
        canvasId: 'jeeliz-canvas',
        NNC: window.__AR_NN__,
        videoSettings: {
          videoElement: video,
          facingMode: facing === 'environment' ? 'environment' : 'user',
          idealWidth: 640,
          idealHeight: 480,
          flipX: false,
          preferFrontCamera: facing === 'user'
        },
        maxFacesDetected: maxFaces,
        followZRot: true,
        animateDelay: 2,
        callbackReady: function (errCode) {
          if (errCode) {
            setStatus('Face tracking is unavailable on this device.');
            post({ type: 'error', code: 'engine_init_' + errCode, message: 'Face tracker could not start (' + errCode + ').' });
            return;
          }
          engineReady = true;
          setStatus('', true);
          post({ type: 'tracking', ready: true });
          startLoop();
        },
        callbackTrack: function (states) {
          // Jeeliz sends an array when maxFacesDetected is above 1.
          if (Array.isArray(states)) trackedFaces = states;
          else trackedFaces = states && typeof states === 'object' ? [states] : [];
        }
      });
    } catch (error) {
      setStatus('Face tracking could not start.');
      post({ type: 'error', code: 'engine_init_failed', message: String((error && error.message) || error) });
    }
  }

  function drawVideoCover(rect) {
    var vw = video.videoWidth || 720;
    var vh = video.videoHeight || 1280;
    var va = vw / vh;
    var ra = rect.w / rect.h;
    var dw, dh;
    if (va > ra) { dh = rect.h; dw = rect.h * va; }
    else { dw = rect.w; dh = rect.w / va; }
    var ox = rect.x + (rect.w - dw) / 2;
    var oy = rect.y + (rect.h - dh) / 2;
    ctx.save();
    if (rect.radius) {
      roundedRectPath(ctx, rect.x, rect.y, rect.w, rect.h, rect.radius);
      ctx.clip();
    }
    if (facing === 'user') {
      ctx.translate(W, 0);
      ctx.scale(-1, 1);
    }
    if (video.readyState >= 2) ctx.drawImage(video, ox, oy, dw, dh);
    ctx.restore();
    return { ox: ox, oy: oy, dw: dw, dh: dh };
  }

  function roundedRectPath(c, x, y, w, h, r) {
    var radius = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + radius, y);
    c.arcTo(x + w, y, x + w, y + h, radius);
    c.arcTo(x + w, y + h, x, y + h, radius);
    c.arcTo(x, y + h, x, y, radius);
    c.arcTo(x, y, x + w, y, radius);
    c.closePath();
  }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function rnd(i) {
    var x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  }
  function hexAlpha(hex, alpha) {
    var value = String(hex || '#ffffff').replace('#', '');
    if (value.length === 3) value = value[0] + value[0] + value[1] + value[1] + value[2] + value[2];
    if (value.length !== 6) value = 'ffffff';
    var r = parseInt(value.slice(0, 2), 16);
    var g = parseInt(value.slice(2, 4), 16);
    var b = parseInt(value.slice(4, 6), 16);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + clamp(alpha, 0, 1) + ')';
  }
  function heart(c, x, y, size, color, rot) {
    c.save();
    c.translate(x, y);
    c.rotate(rot || 0);
    c.scale(size / 32, size / 32);
    c.beginPath();
    c.moveTo(0, 10);
    c.bezierCurveTo(-22, -8, -14, -26, 0, -12);
    c.bezierCurveTo(14, -26, 22, -8, 0, 10);
    c.closePath();
    c.fillStyle = color;
    c.fill();
    c.restore();
  }
  function star(c, x, y, radius, color, rot, points, inner) {
    var spikes = points || 5;
    var innerRatio = inner || 0.45;
    c.save();
    c.translate(x, y);
    c.rotate(rot || 0);
    c.beginPath();
    for (var i = 0; i < spikes * 2; i += 1) {
      var r = i % 2 === 0 ? radius : radius * innerRatio;
      var a = (Math.PI * i) / spikes - Math.PI / 2;
      if (i === 0) c.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    c.closePath();
    c.fillStyle = color;
    c.fill();
    c.restore();
  }
  function sparkle(c, x, y, size, color, alpha) {
    c.save();
    c.globalAlpha = clamp(alpha === undefined ? 1 : alpha, 0, 1);
    c.strokeStyle = color;
    c.lineWidth = Math.max(1.5, size * 0.18);
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(x - size, y); c.lineTo(x + size, y);
    c.moveTo(x, y - size); c.lineTo(x, y + size);
    c.stroke();
    c.restore();
  }
  function butterfly(c, x, y, size, color, rot, phase) {
    c.save();
    c.translate(x, y);
    c.rotate(rot || 0);
    var flap = 0.45 + 0.55 * Math.abs(Math.sin(phase));
    c.fillStyle = color;
    c.globalAlpha = 0.9;
    c.beginPath();
    c.ellipse(-size * 0.55 * flap, -size * 0.18, size * 0.62 * flap, size * 0.42, -0.45, 0, Math.PI * 2);
    c.fill();
    c.beginPath();
    c.ellipse(size * 0.55 * flap, -size * 0.18, size * 0.62 * flap, size * 0.42, 0.45, 0, Math.PI * 2);
    c.fill();
    c.beginPath();
    c.ellipse(-size * 0.42 * flap, size * 0.32, size * 0.42 * flap, size * 0.3, -0.7, 0, Math.PI * 2);
    c.fill();
    c.beginPath();
    c.ellipse(size * 0.42 * flap, size * 0.32, size * 0.42 * flap, size * 0.3, 0.7, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = 'rgba(255,255,255,0.85)';
    c.beginPath();
    c.ellipse(0, 0, size * 0.09, size * 0.42, 0, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }
  function glowStroke(c, color, width, blur) {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.lineJoin = 'round';
    c.lineCap = 'round';
    c.shadowColor = color;
    c.shadowBlur = blur;
  }

  function drawEffect(state, fx, fy, fs, rot, yaw, pitch, t) {
    var p0 = palette[0] || '#ff2d95';
    var p1 = palette[1] || '#00e5ff';
    var p2 = palette[2] || '#ffffff';
    var p3 = palette[3] || p0;
    var mouth = 0;
    if (state && Array.isArray(state.expressions) && state.expressions.length) {
      mouth = clamp(Number(state.expressions[0]) || 0, 0, 1);
    }
    var baseY = fy;
    ctx.save();
    ctx.translate(fx, baseY);
    ctx.rotate(rot);
    ctx.translate(-fx, -baseY);

    if (kind === 'hearts') {
      if (style === 'shower') {
        for (var i = 0; i < 18; i += 1) {
          var hx = rnd(i) * W;
          var speed = 0.045 + rnd(i + 40) * 0.06;
          var hy = H - ((t * speed * H + rnd(i + 9) * H) % (H + 120));
          var hs = 18 + rnd(i + 3) * 24;
          heart(ctx, hx + Math.sin(t * 1.4 + i) * 28, hy, hs, i % 3 === 0 ? p1 : p0, Math.sin(t + i) * 0.3);
        }
        heart(ctx, fx, fy - fs * 0.72, fs * 0.2, p2, Math.sin(t * 2) * 0.1);
      } else if (style === 'pulse') {
        var pulse = 1 + 0.16 * Math.sin(t * 5);
        heart(ctx, fx - fs * 0.72, fy - fs * 0.2, fs * 0.24 * pulse, p0, -0.25 + Math.sin(t * 2) * 0.08);
        heart(ctx, fx + fs * 0.72, fy - fs * 0.2, fs * 0.24 * pulse, p1, 0.25 - Math.sin(t * 2) * 0.08);
        heart(ctx, fx, fy - fs * 0.84, fs * 0.2 * (2 - pulse), p2, 0);
        for (var j = 0; j < 8; j += 1) {
          var ang = t * 0.8 + j * Math.PI / 4;
          var rr = fs * (0.82 + 0.1 * Math.sin(t * 2 + j));
          heart(ctx, fx + Math.cos(ang) * rr, fy + Math.sin(ang) * rr * 0.75, fs * 0.07, j % 2 ? p1 : p0, ang);
        }
      } else if (style === 'confetti') {
        for (var ci = 0; ci < 24; ci += 1) {
          var ccol = palette[ci % palette.length] || p0;
          var cang = t * 0.9 + ci * 0.7;
          var cr = fs * (0.55 + 0.55 * rnd(ci + 4));
          var cx = fx + Math.cos(cang) * cr;
          var cy = fy + Math.sin(cang * 1.3) * cr * 0.8;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(cang * 2 + ci);
          ctx.fillStyle = hexAlpha(ccol, 0.9);
          ctx.fillRect(-fs * 0.025, -fs * 0.05, fs * 0.05, fs * 0.1);
          ctx.restore();
        }
        for (var cj = 0; cj < 10; cj += 1) {
          var cdx = fx + (rnd(cj + 70) - 0.5) * fs * 2.1;
          var cdy = fy - fs * 0.9 + ((t * 0.13 + rnd(cj + 30)) % 1) * fs * 2;
          ctx.fillStyle = hexAlpha(palette[cj % palette.length] || p1, 0.85);
          ctx.beginPath();
          ctx.arc(cdx, cdy, fs * 0.022, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (kind === 'neon') {
      ctx.save();
      if (style === 'horns') {
        ctx.shadowColor = p0; ctx.shadowBlur = 28;
        ctx.fillStyle = p0;
        for (var s = -1; s <= 1; s += 2) {
          ctx.beginPath();
          ctx.moveTo(fx + s * fs * 0.34, fy - fs * 0.48);
          ctx.quadraticCurveTo(fx + s * fs * 0.95, fy - fs * 0.9, fx + s * fs * 0.62, fy - fs * 1.32);
          ctx.quadraticCurveTo(fx + s * fs * 0.7, fy - fs * 0.78, fx + s * fs * 0.16, fy - fs * 0.58);
          ctx.closePath();
          ctx.fill();
        }
        glowStroke(ctx, p1, Math.max(3, fs * 0.018), 20);
        ctx.beginPath();
        ctx.ellipse(fx, fy, fs * 0.58, fs * 0.75, 0, 0, Math.PI * 2);
        ctx.stroke();
        glowStroke(ctx, p2, Math.max(2, fs * 0.01), 14);
        ctx.beginPath();
        ctx.ellipse(fx, fy - fs * 0.02, fs * 0.5, fs * 0.64, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (style === 'shades' || style === 'visor') {
        var vy = style === 'shades' ? fy - fs * 0.1 : fy - fs * 0.1;
        var vw = fs * (style === 'shades' ? 1.14 : 1.02);
        var vh = fs * (style === 'shades' ? 0.3 : 0.2);
        ctx.shadowColor = p0; ctx.shadowBlur = 26;
        roundedRectPath(ctx, fx - vw / 2 + yaw * fs * 0.1, vy - vh / 2 - pitch * fs * 0.08, vw, vh, vh * 0.42);
        var grad = ctx.createLinearGradient(fx - vw / 2, vy, fx + vw / 2, vy);
        grad.addColorStop(0, hexAlpha(p0, 0.78));
        grad.addColorStop(0.5, hexAlpha(p1, 0.78));
        grad.addColorStop(1, hexAlpha(p0, 0.78));
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.lineWidth = Math.max(3, fs * 0.022);
        ctx.strokeStyle = p2;
        ctx.stroke();
        if (style === 'visor') {
          var scan = ((t * 0.55) % 1) * vw;
          ctx.save();
          roundedRectPath(ctx, fx - vw / 2, vy - vh / 2, vw, vh, vh * 0.42);
          ctx.clip();
          ctx.fillStyle = hexAlpha(p2, 0.45);
          ctx.fillRect(fx - vw / 2 + scan, vy - vh / 2, fs * 0.08, vh);
          ctx.restore();
          glowStroke(ctx, p1, Math.max(2, fs * 0.014), 18);
          ctx.beginPath();
          ctx.moveTo(fx - vw * 0.5, vy);
          ctx.lineTo(fx - fs * 0.72, vy + fs * 0.05);
          ctx.moveTo(fx + vw * 0.5, vy);
          ctx.lineTo(fx + fs * 0.72, vy + fs * 0.05);
          ctx.stroke();
        } else {
          ctx.fillStyle = 'rgba(255,255,255,0.28)';
          roundedRectPath(ctx, fx - vw * 0.34, vy - vh * 0.28, vw * 0.2, vh * 0.14, vh * 0.06);
          ctx.fill();
        }
      }
      ctx.restore();
    } else if (kind === 'mask') {
      if (style === 'cat') {
        ctx.fillStyle = p0;
        for (var cs = -1; cs <= 1; cs += 2) {
          ctx.beginPath();
          ctx.moveTo(fx + cs * fs * 0.24, fy - fs * 0.58);
          ctx.lineTo(fx + cs * fs * 0.5, fy - fs * 0.98);
          ctx.lineTo(fx + cs * fs * 0.64, fy - fs * 0.5);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = hexAlpha(p1, 0.9);
          ctx.beginPath();
          ctx.moveTo(fx + cs * fs * 0.32, fy - fs * 0.58);
          ctx.lineTo(fx + cs * fs * 0.48, fy - fs * 0.86);
          ctx.lineTo(fx + cs * fs * 0.55, fy - fs * 0.53);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = p0;
        }
        ctx.fillStyle = p1;
        ctx.beginPath();
        ctx.moveTo(fx - fs * 0.08, fy + fs * 0.18);
        ctx.lineTo(fx + fs * 0.08, fy + fs * 0.18);
        ctx.lineTo(fx, fy + fs * 0.28);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = p2;
        ctx.lineWidth = Math.max(2, fs * 0.016);
        ctx.lineCap = 'round';
        for (var w = -1; w <= 1; w += 1) {
          ctx.beginPath();
          ctx.moveTo(fx - fs * 0.12, fy + fs * 0.24);
          ctx.quadraticCurveTo(fx - fs * 0.55, fy + fs * 0.14 + w * fs * 0.08, fx - fs * 0.78, fy + fs * 0.2 + w * fs * 0.1);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(fx + fs * 0.12, fy + fs * 0.24);
          ctx.quadraticCurveTo(fx + fs * 0.55, fy + fs * 0.14 + w * fs * 0.08, fx + fs * 0.78, fy + fs * 0.2 + w * fs * 0.1);
          ctx.stroke();
        }
        ctx.fillStyle = hexAlpha(p0, 0.65);
        for (var es = -1; es <= 1; es += 2) {
          ctx.beginPath();
          ctx.ellipse(fx + es * fs * 0.25, fy - fs * 0.12, fs * 0.19, fs * 0.15, es * 0.16, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.strokeStyle = p1;
        ctx.lineWidth = Math.max(2, fs * 0.015);
        ctx.beginPath();
        ctx.ellipse(fx, fy, fs * 0.62, fs * 0.42, 0, 0.1, Math.PI - 0.1);
        ctx.stroke();
      } else if (style === 'superhero') {
        ctx.fillStyle = hexAlpha(p0, 0.9);
        ctx.beginPath();
        ctx.ellipse(fx, fy - fs * 0.16, fs * 0.62, fs * 0.3, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = p1;
        for (var ms = -1; ms <= 1; ms += 2) {
          ctx.beginPath();
          ctx.moveTo(fx + ms * fs * 0.12, fy - fs * 0.15);
          ctx.quadraticCurveTo(fx + ms * fs * 0.3, fy - fs * 0.34, fx + ms * fs * 0.5, fy - fs * 0.16);
          ctx.quadraticCurveTo(fx + ms * fs * 0.3, fy - fs * 0.04, fx + ms * fs * 0.12, fy - fs * 0.15);
          ctx.fill();
        }
        ctx.strokeStyle = p2;
        ctx.lineWidth = Math.max(3, fs * 0.02);
        ctx.beginPath();
        ctx.ellipse(fx, fy - fs * 0.16, fs * 0.62, fs * 0.3, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = hexAlpha(p2, 0.4);
        ctx.beginPath();
        ctx.ellipse(fx - fs * 0.3, fy - fs * 0.24, fs * 0.14, fs * 0.05, -0.3, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (kind === 'animal') {
      if (style === 'dog') {
        ctx.fillStyle = p0;
        for (var d = -1; d <= 1; d += 2) {
          ctx.save();
          ctx.translate(fx + d * fs * 0.56, fy - fs * 0.34);
          ctx.rotate(d * (0.25 + 0.08 * Math.sin(t * 3)));
          ctx.beginPath();
          ctx.ellipse(0, fs * 0.3, fs * 0.2, fs * 0.48, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = p1;
          ctx.beginPath();
          ctx.ellipse(0, fs * 0.34, fs * 0.1, fs * 0.32, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          ctx.fillStyle = p0;
        }
        ctx.fillStyle = p0;
        ctx.beginPath();
        ctx.ellipse(fx, fy + fs * 0.18, fs * 0.13, fs * 0.09, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = p2;
        var tongueWag = Math.sin(t * 4) * fs * 0.04;
        ctx.beginPath();
        ctx.ellipse(fx + tongueWag, fy + fs * 0.4 + mouth * fs * 0.08, fs * 0.11, fs * (0.14 + mouth * 0.1), 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (style === 'bunny') {
        ctx.fillStyle = p0;
        for (var b = -1; b <= 1; b += 2) {
          ctx.save();
          ctx.translate(fx + b * fs * 0.26, fy - fs * 0.58);
          ctx.rotate(b * (0.09 + 0.06 * Math.sin(t * 2.4)));
          ctx.beginPath();
          ctx.ellipse(0, -fs * 0.42, fs * 0.17, fs * 0.56, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = p1;
          ctx.beginPath();
          ctx.ellipse(0, -fs * 0.4, fs * 0.085, fs * 0.4, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          ctx.fillStyle = p0;
        }
        ctx.fillStyle = p1;
        ctx.beginPath();
        ctx.ellipse(fx, fy + fs * 0.2, fs * 0.09, fs * 0.07, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = hexAlpha(p0, 0.8);
        for (var bk = -1; bk <= 1; bk += 2) {
          ctx.beginPath();
          ctx.ellipse(fx + bk * fs * 0.27, fy + fs * 0.24, fs * 0.13, fs * 0.09, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (kind === 'beauty') {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      var glow = ctx.createRadialGradient(fx, fy, fs * 0.08, fx, fy, fs * 0.9);
      glow.addColorStop(0, hexAlpha(p1, 0.42));
      glow.addColorStop(0.55, hexAlpha(p0, 0.2));
      glow.addColorStop(1, hexAlpha(p0, 0));
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.ellipse(fx, fy, fs * 0.86, fs * 0.95, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      if (style === 'rose') {
        ctx.fillStyle = hexAlpha(p0, 0.34);
        for (var ch = -1; ch <= 1; ch += 2) {
          ctx.beginPath();
          ctx.ellipse(fx + ch * fs * 0.34, fy + fs * 0.14, fs * 0.21, fs * 0.13, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = hexAlpha(p2, 0.6);
        ctx.beginPath();
        ctx.ellipse(fx, fy + fs * 0.34, fs * 0.19, fs * (0.065 + mouth * 0.05), 0, 0, Math.PI * 2);
        ctx.fill();
        for (var petal = 0; petal < 7; petal += 1) {
          var pa = t * 0.5 + petal * 0.9;
          var px = fx + Math.cos(pa) * fs * (0.7 + 0.1 * Math.sin(t + petal));
          var py = fy + Math.sin(pa) * fs * 0.68 - fs * 0.1;
          ctx.fillStyle = hexAlpha(petal % 2 ? p0 : p1, 0.8);
          ctx.beginPath();
          ctx.ellipse(px, py, fs * 0.075, fs * 0.042, pa, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (style === 'glow') {
        for (var sp = 0; sp < 12; sp += 1) {
          var sa = t * 0.7 + sp * Math.PI / 6;
          var sr = fs * (0.62 + 0.22 * rnd(sp + 2));
          sparkle(ctx, fx + Math.cos(sa) * sr, fy + Math.sin(sa) * sr * 0.86, fs * (0.02 + 0.025 * rnd(sp)), p2, 0.5 + 0.5 * Math.sin(t * 3 + sp));
        }
      }
    } else if (kind === 'funny') {
      if (style === 'bigeyes') {
        for (var ey = -1; ey <= 1; ey += 2) {
          var cx = fx + ey * fs * 0.27 + yaw * fs * 0.1;
          var cy = fy - fs * 0.14 - pitch * fs * 0.06;
          var r = fs * 0.25;
          ctx.fillStyle = p0;
          ctx.beginPath();
          ctx.ellipse(cx, cy, r, r * 0.95, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = p1;
          ctx.lineWidth = Math.max(3, fs * 0.022);
          ctx.stroke();
          var pr = r * 0.42;
          ctx.fillStyle = p1;
          ctx.beginPath();
          ctx.arc(cx + clamp(yaw, -1, 1) * r * 0.3 + Math.sin(t * 1.3 + ey) * r * 0.12, cy + clamp(pitch, -1, 1) * r * 0.25, pr, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = p2;
          ctx.beginPath();
          ctx.arc(cx - pr * 0.25, cy - pr * 0.3, pr * 0.25, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (style === 'mustache') {
        ctx.fillStyle = p0;
        ctx.beginPath();
        ctx.moveTo(fx, fy + fs * 0.15);
        ctx.bezierCurveTo(fx - fs * 0.22, fy + fs * 0.04, fx - fs * 0.46, fy + fs * 0.16, fx - fs * 0.52, fy + fs * 0.34);
        ctx.bezierCurveTo(fx - fs * 0.3, fy + fs * 0.3, fx - fs * 0.14, fy + fs * 0.24, fx, fy + fs * 0.19);
        ctx.bezierCurveTo(fx + fs * 0.14, fy + fs * 0.24, fx + fs * 0.3, fy + fs * 0.3, fx + fs * 0.52, fy + fs * 0.34);
        ctx.bezierCurveTo(fx + fs * 0.46, fy + fs * 0.16, fx + fs * 0.22, fy + fs * 0.04, fx, fy + fs * 0.15);
        ctx.fill();
        ctx.strokeStyle = p1;
        ctx.lineWidth = Math.max(2, fs * 0.014);
        ctx.beginPath();
        ctx.ellipse(fx + fs * 0.27, fy - fs * 0.14, fs * 0.16, fs * 0.15, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(fx + fs * 0.41, fy + fs * 0.02);
        ctx.quadraticCurveTo(fx + fs * 0.52, fy + fs * 0.3, fx + fs * 0.4, fy + fs * 0.48);
        ctx.stroke();
      }
    } else if (kind === 'character3d') {
      var bobY = fy - fs * 0.62 + Math.sin(t * 2.2) * fs * 0.025;
      var bobX = fx + yaw * fs * 0.16;
      if (style === 'robot') {
        ctx.save();
        ctx.translate(bobX, bobY);
        ctx.rotate(rot * 0.5);
        ctx.lineWidth = Math.max(3, fs * 0.02);
        glowStroke(ctx, p0, Math.max(3, fs * 0.022), 16);
        ctx.beginPath();
        ctx.moveTo(0, -fs * 0.26);
        ctx.lineTo(0, -fs * 0.42);
        ctx.stroke();
        ctx.fillStyle = p2;
        ctx.beginPath();
        ctx.arc(0, -fs * 0.44, fs * 0.045, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
        var rw = fs * 0.6;
        var rh = fs * 0.42;
        var rg = ctx.createLinearGradient(-rw / 2, 0, rw / 2, 0);
        rg.addColorStop(0, '#94a3b8');
        rg.addColorStop(0.5, p1);
        rg.addColorStop(1, '#475569');
        ctx.fillStyle = rg;
        roundedRectPath(ctx, -rw / 2, -rh / 2, rw, rh, rh * 0.2);
        ctx.fill();
        ctx.strokeStyle = p0;
        ctx.lineWidth = Math.max(3, fs * 0.02);
        ctx.stroke();
        for (var rs = -1; rs <= 1; rs += 2) {
          var rex = rs * rw * 0.22;
          var rey = -rh * 0.06;
          ctx.fillStyle = '#0f172a';
          ctx.beginPath();
          ctx.arc(rex, rey, fs * 0.07, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowColor = p0; ctx.shadowBlur = 18;
          ctx.fillStyle = p0;
          ctx.beginPath();
          ctx.arc(rex + yaw * fs * 0.02, rey + pitch * fs * 0.015, fs * 0.032, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowBlur = 0;
        }
        ctx.strokeStyle = p0;
        ctx.lineWidth = Math.max(2, fs * 0.016);
        ctx.beginPath();
        for (var mx = -0.16; mx <= 0.161; mx += 0.08) {
          var my = rh * 0.2 + (Math.abs(mx) < 0.02 ? fs * 0.02 : 0);
          if (mx === -0.16) ctx.moveTo(mx * rw, my);
          else ctx.lineTo(mx * rw, my);
        }
        ctx.stroke();
        ctx.restore();
      } else if (style === 'dragon') {
        var flap = Math.sin(t * 5) * 0.35;
        ctx.save();
        ctx.translate(fx, fy + fs * 0.05);
        ctx.rotate(rot * 0.4);
        for (var ds = -1; ds <= 1; ds += 2) {
          ctx.save();
          ctx.scale(ds, 1);
          ctx.rotate(-0.35 + flap * ds);
          ctx.fillStyle = hexAlpha(p1, 0.92);
          ctx.beginPath();
          ctx.moveTo(fs * 0.42, -fs * 0.1);
          ctx.quadraticCurveTo(fs * 1.15, -fs * 0.55, fs * 1.18, fy * 0);
          ctx.quadraticCurveTo(fs * 1.0, fs * 0.3, fs * 0.5, fs * 0.22);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        ctx.restore();
        ctx.save();
        ctx.translate(bobX, bobY);
        ctx.rotate(rot * 0.5);
        ctx.fillStyle = p0;
        ctx.beginPath();
        ctx.ellipse(0, 0, fs * 0.33, fs * 0.27, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = p1;
        ctx.beginPath();
        ctx.moveTo(-fs * 0.21, -fs * 0.16);
        ctx.lineTo(-fs * 0.13, -fs * 0.42);
        ctx.lineTo(-fs * 0.02, -fs * 0.2);
        ctx.moveTo(fs * 0.21, -fs * 0.16);
        ctx.lineTo(fs * 0.13, -fs * 0.42);
        ctx.lineTo(fs * 0.02, -fs * 0.2);
        ctx.fill();
        ctx.fillStyle = p2;
        for (var de = -1; de <= 1; de += 2) {
          ctx.beginPath();
          ctx.arc(de * fs * 0.13 + yaw * fs * 0.025, -fs * 0.02, fs * 0.05, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#0f172a';
          ctx.beginPath();
          ctx.arc(de * fs * 0.13 + yaw * fs * 0.035, -fs * 0.02, fs * 0.022, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = p2;
        }
        ctx.fillStyle = hexAlpha(p1, 0.85);
        for (var nostril = -1; nostril <= 1; nostril += 2) {
          ctx.beginPath();
          ctx.arc(nostril * fs * 0.05, fs * 0.09, fs * 0.018, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    } else if (kind === 'magic') {
      if (style === 'halo') {
        ctx.save();
        ctx.translate(fx, fy - fs * 0.82 + Math.sin(t * 1.8) * fs * 0.03);
        ctx.scale(1, 0.3);
        glowStroke(ctx, p0, Math.max(5, fs * 0.035), 26);
        ctx.beginPath();
        ctx.arc(0, 0, fs * 0.46, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = p2;
        ctx.lineWidth = Math.max(2, fs * 0.012);
        ctx.stroke();
        ctx.restore();
        for (var g = 0; g < 9; g += 1) {
          var ga = t * 0.8 + g * 0.7;
          sparkle(ctx, fx + Math.cos(ga) * fs * (0.5 + 0.2 * rnd(g)), fy - fs * 0.72 + Math.sin(ga * 1.4) * fs * 0.25, fs * (0.025 + 0.03 * rnd(g + 3)), p1, 0.5 + 0.5 * Math.sin(t * 3 + g));
        }
      } else if (style === 'stars') {
        for (var st = 0; st < 7; st += 1) {
          var sa = t * 1.1 + st * Math.PI * 2 / 7;
          var sx = fx + Math.cos(sa) * fs * 0.58;
          var sy = fy - fs * 0.7 + Math.sin(sa) * fs * 0.15;
          star(ctx, sx, sy, fs * (0.09 + (st % 2) * 0.035), st % 2 ? p1 : p0, t * 2 + st, 5, 0.45);
        }
        star(ctx, fx, fy - fs * 0.84, fs * 0.15, p2, Math.sin(t) * 0.25, 5, 0.45);
      } else if (style === 'portal') {
        ctx.save();
        ctx.translate(fx, fy);
        ctx.rotate(t * 0.35);
        for (var ring = 0; ring < 4; ring += 1) {
          glowStroke(ctx, ring % 2 ? p1 : p0, Math.max(3, fs * 0.022), 22);
          ctx.beginPath();
          ctx.ellipse(0, 0, fs * (0.68 + ring * 0.08), fs * (0.82 + ring * 0.05), ring * 0.5, ring * 0.7, ring * 0.7 + Math.PI * 1.25);
          ctx.stroke();
        }
        ctx.restore();
        for (var pp = 0; pp < 10; pp += 1) {
          var ppa = -t * 0.9 + pp * Math.PI * 2 / 10;
          sparkle(ctx, fx + Math.cos(ppa) * fs * 0.88, fy + Math.sin(ppa) * fs * 0.98, fs * 0.035, pp % 2 ? p2 : p1, 0.8);
        }
      }
    } else if (kind === 'fire') {
      if (style === 'smoke') {
        for (var sm = 0; sm < 9; sm += 1) {
          var smx = fx + Math.sin(t * 0.6 + sm * 1.7) * fs * 0.55 + (rnd(sm) - 0.5) * fs * 0.7;
          var smy = fy - fs * 0.35 - ((t * 0.11 + rnd(sm + 5)) % 1) * fs * 1.1;
          var smr = fs * (0.14 + 0.17 * rnd(sm + 2));
          var smg = ctx.createRadialGradient(smx, smy, 0, smx, smy, smr);
          smg.addColorStop(0, hexAlpha(sm % 2 ? p0 : p1, 0.3));
          smg.addColorStop(1, hexAlpha(p1, 0));
          ctx.fillStyle = smg;
          ctx.beginPath();
          ctx.arc(smx, smy, smr, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (style === 'breath') {
        var flame = Math.max(0.12, mouth);
        var mx = fx;
        var my = fy + fs * 0.34;
        for (var f = 0; f < 8; f += 1) {
          var flick = Math.sin(t * 11 + f * 1.9);
          var fl = fs * (0.28 + f * 0.09) * flame;
          var fy2 = my + fl * 0.62 + fs * 0.08;
          var fw = fs * (0.13 - f * 0.008) * (0.85 + 0.2 * flick);
          var fg = ctx.createLinearGradient(mx, my, mx, fy2 + fl * 0.5);
          fg.addColorStop(0, f > 3 ? p0 : p1);
          fg.addColorStop(0.6, f > 4 ? p0 : p2);
          fg.addColorStop(1, hexAlpha(p0, 0));
          ctx.fillStyle = fg;
          ctx.beginPath();
          ctx.moveTo(mx - fw, my);
          ctx.quadraticCurveTo(mx - fw * 2 + flick * fs * 0.03, my + fl * 0.55, mx + flick * fw * 0.8, my + fl * 0.95);
          ctx.quadraticCurveTo(mx + fw * 2 + flick * fs * 0.03, my + fl * 0.55, mx + fw, my);
          ctx.closePath();
          ctx.fill();
        }
        for (var em = 0; em < 8; em += 1) {
          var emy = my + ((t * 0.5 + rnd(em)) % 1) * fs * 0.95;
          ctx.fillStyle = hexAlpha(em % 2 ? p1 : p2, 0.8);
          ctx.beginPath();
          ctx.arc(mx + Math.sin(t * 3 + em) * fs * 0.22 * flame, emy, fs * 0.012, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (kind === 'background') {
      if (style === 'galaxy') {
        for (var gs = 0; gs < 30; gs += 1) {
          var gx = rnd(gs) * W;
          var gy = rnd(gs + 20) * H;
          ctx.fillStyle = hexAlpha(gs % 3 === 0 ? p1 : p2, 0.45 + 0.4 * Math.sin(t * 2 + gs));
          ctx.beginPath();
          ctx.arc(gx, gy, 1.5 + rnd(gs + 7) * 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
        glowStroke(ctx, p1, 6, 24);
        roundedRectPath(ctx, 14, 14, W - 28, H - 28, 42);
        ctx.stroke();
      } else if (style === 'neonframe') {
        var nx = (t * 0.12) % 1;
        glowStroke(ctx, p0, 10, 28);
        roundedRectPath(ctx, 20, 20, W - 40, H - 40, 46);
        ctx.stroke();
        glowStroke(ctx, p1, 5, 22);
        roundedRectPath(ctx, 34, 34, W - 68, H - 68, 38);
        ctx.stroke();
        for (var nb = 0; nb < 12; nb += 1) {
          var bx = ((rnd(nb) + nx * (0.3 + rnd(nb + 4))) % 1) * W;
          var by = (rnd(nb + 8) * H + Math.sin(t + nb) * 30) % H;
          ctx.fillStyle = hexAlpha(nb % 2 ? p1 : p0, 0.35);
          ctx.beginPath();
          ctx.arc(bx, by, 10 + rnd(nb + 2) * 22, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (kind === 'animated') {
      if (style === 'rainbow') {
        var colors = palette.length > 2 ? palette : ['#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#8b5cf6'];
        for (var rb = 0; rb < colors.length; rb += 1) {
          ctx.strokeStyle = colors[rb];
          ctx.lineWidth = Math.max(5, fs * 0.044);
          ctx.lineCap = 'round';
          ctx.globalAlpha = 0.88;
          ctx.beginPath();
          ctx.arc(fx, fy - fs * 0.35, fs * (0.85 - rb * 0.065), Math.PI * (1.02 + 0.03 * Math.sin(t + rb)), Math.PI * (1.98 + 0.03 * Math.sin(t + rb)));
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        for (var cl = -1; cl <= 1; cl += 2) {
          var clx = fx + cl * fs * 0.72;
          var cly = fy - fs * 0.1 + Math.sin(t * 1.5 + cl) * fs * 0.04;
          ctx.beginPath();
          ctx.arc(clx - fs * 0.11, cly, fs * 0.11, 0, Math.PI * 2);
          ctx.arc(clx + fs * 0.02, cly - fs * 0.05, fs * 0.15, 0, Math.PI * 2);
          ctx.arc(clx + fs * 0.16, cly, fs * 0.1, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (style === 'butterflies') {
        var aurora = ctx.createLinearGradient(0, fy - fs, 0, fy - fs * 0.4);
        aurora.addColorStop(0, hexAlpha(p0, 0.55));
        aurora.addColorStop(0.5, hexAlpha(p1, 0.4));
        aurora.addColorStop(1, hexAlpha(p2, 0));
        ctx.fillStyle = aurora;
        ctx.beginPath();
        ctx.ellipse(fx, fy - fs * 0.85, fs * 0.9, fs * 0.25, Math.sin(t) * 0.1, 0, Math.PI * 2);
        ctx.fill();
        for (var bf = 0; bf < 5; bf += 1) {
          var ba = t * 0.9 + bf * Math.PI * 2 / 5;
          butterfly(ctx, fx + Math.cos(ba) * fs * (0.78 + 0.08 * Math.sin(t + bf)), fy - fs * 0.25 + Math.sin(ba * 1.7) * fs * 0.55, fs * 0.11, bf % 2 ? p1 : p0, Math.sin(t * 2 + bf) * 0.4, t * 8 + bf);
        }
      }
    } else if (kind === 'interactive') {
      if (style === 'fireworks') {
        var boost = 0.35 + mouth * 0.9;
        for (var fw = 0; fw < 5; fw += 1) {
          var cyc = (t * 0.45 + rnd(fw) * 2) % 1;
          var cx = fx + (rnd(fw + 10) - 0.5) * fs * 1.6;
          var cy = fy - fs * (0.8 + rnd(fw + 4) * 0.35);
          if (cyc < 0.55) {
            var frac = cyc / 0.55;
            var rad = fs * (0.05 + frac * 0.42) * boost;
            var col = palette[fw % palette.length] || p0;
            for (var p = 0; p < 12; p += 1) {
              var pa = p * Math.PI / 6 + fw;
              var alpha = (1 - frac) * 0.95;
              ctx.fillStyle = hexAlpha(col, alpha);
              ctx.beginPath();
              ctx.arc(cx + Math.cos(pa) * rad, cy + Math.sin(pa) * rad + frac * frac * fs * 0.18, Math.max(2, fs * 0.022 * (1 - frac * 0.5)), 0, Math.PI * 2);
              ctx.fill();
            }
            sparkle(ctx, cx, cy, fs * 0.05 * (1 - frac * 0.5), p2, 1 - frac);
          }
        }
        ctx.fillStyle = hexAlpha(p2, 0.35);
        roundedRectPath(ctx, fx - fs * 0.5, fy - fs * 0.98, fs, fs * 0.16, fs * 0.08);
        ctx.fill();
      } else if (style === 'winkstar') {
        var energy = 0.55 + mouth * 0.7 + Math.abs(Math.sin(t * 1.5)) * 0.15;
        for (var ws = 0; ws < 9; ws += 1) {
          var wa = t * 1.3 + ws * Math.PI * 2 / 9;
          var wx = fx + Math.cos(wa) * fs * 0.82 * energy;
          var wy = fy - fs * 0.55 + Math.sin(wa) * fs * 0.38 * energy;
          star(ctx, wx, wy, fs * (0.07 + 0.04 * rnd(ws)) * energy, ws % 2 ? p0 : p1, t * 2 + ws, 5, 0.45);
        }
        star(ctx, fx + yaw * fs * 0.12, fy - fs * 0.88, fs * 0.16 * energy, p2, t * 0.8, 5, 0.45);
      }
    } else {
      heart(ctx, fx - fs * 0.7, fy - fs * 0.2, fs * 0.22, p0, -0.2);
      heart(ctx, fx + fs * 0.7, fy - fs * 0.2, fs * 0.22, p1, 0.2);
    }
    ctx.restore();
  }

  function drawFrame(now) {
    var t = now / 1000;
    // Background modes fill the canvas, then the camera sits in a rounded inset.
    if (kind === 'background') {
      var bg = ctx.createLinearGradient(0, 0, W, H);
      if (style === 'galaxy') {
        bg.addColorStop(0, '#0b1026');
        bg.addColorStop(0.5, p0);
        bg.addColorStop(1, '#050816');
      } else {
        bg.addColorStop(0, '#12061f');
        bg.addColorStop(0.5, '#1e1b4b');
        bg.addColorStop(1, '#082f49');
      }
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      for (var bi = 0; bi < 18; bi += 1) {
        var bx = rnd(bi) * W;
        var by = rnd(bi + 30) * H;
        ctx.fillStyle = hexAlpha(bi % 2 ? p1 : p2, 0.18 + 0.18 * Math.sin(t * 1.3 + bi));
        ctx.beginPath();
        ctx.arc(bx, by, 12 + rnd(bi + 7) * 30, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, W, H);
    }
    var inset = kind === 'background' ? 0.075 * W : 0;
    var rect = { x: inset, y: inset, w: W - inset * 2, h: H - inset * 2, radius: kind === 'background' ? 48 : 0 };
    var mapped = drawVideoCover(rect);
    var detectedFaces = [];
    for (var fi = 0; fi < trackedFaces.length; fi += 1) {
      var face = trackedFaces[fi];
      if (face && (face.detected === true || Number(face.detected) > 0.5)) detectedFaces.push(face);
    }
    if (kind === 'mask3d') {
      renderMask3d(detectedFaces.length ? detectedFaces[0] : null, mapped, t, now);
    } else if (detectedFaces.length) {
      for (var fj = 0; fj < detectedFaces.length; fj += 1) {
        var activeFace = detectedFaces[fj];
        var nx = clamp((activeFace.x + 1) / 2, 0, 1);
        var ny = clamp((1 - activeFace.y) / 2, 0, 1);
        var px = mapped.ox + nx * mapped.dw;
        var py = mapped.oy + ny * mapped.dh;
        var fx = facing === 'user' ? W - px : px;
        var fs = Math.max(70, (Number(activeFace.s) || 0.35) * mapped.dw * 1.12);
        var rot = (facing === 'user' ? -1 : 1) * (Number(activeFace.rz) || 0);
        var yaw = (facing === 'user' ? -1 : 1) * (Number(activeFace.ry) || 0);
        var pitch = Number(activeFace.rx) || 0;
        drawEffect(activeFace, fx, py, fs, rot, yaw, pitch, t);
      }
    }
    var showHint = false;
    if (engineReady && !detectedFaces.length) {
      if (kind === 'mask3d') {
        showHint = now - mask3d.viewStartedAt > 1600 && (!mask3d.hasTrack || now - mask3d.lastFaceAt > 500);
      } else {
        showHint = true;
      }
    }
    if (showHint) {
      ctx.save();
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = 'rgba(0,0,0,0.42)';
      roundedRectPath(ctx, W / 2 - 220, H - 190, 440, 82, 41);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 30px -apple-system, BlinkMacSystemFont, Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Hold the camera on your face', W / 2, H - 138);
      ctx.restore();
    }
    if (recording && Date.now() - recordStarted > maxRecordMs) stopRecording();
  }

  function startLoop() {
    if (rafId) cancelAnimationFrame(rafId);
    function frame(now) {
      if (destroyed) return;
      rafId = requestAnimationFrame(frame);
      if (now - lastFrame < 28) return;
      lastFrame = now;
      try { drawFrame(now); } catch (e) { /* keep the camera alive if a frame glitches */ }
    }
    rafId = requestAnimationFrame(frame);
  }

  function arrayBufferToBase64(buffer) {
    var bytes = new Uint8Array(buffer);
    var binary = '';
    var chunk = 0x8000;
    for (var i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  function capturePhoto() {
    if (!video || !video.videoWidth) {
      post({ type: 'error', code: 'camera_not_ready', message: 'The camera is not ready yet.' });
      return;
    }
    try {
      drawFrame(performance.now());
      var dataUrl = canvas.toDataURL('image/jpeg', 0.92);
      post({ type: 'capture', media: 'photo', dataUrl: dataUrl, width: W, height: H });
    } catch (e) {
      post({ type: 'error', code: 'photo_failed', message: 'The photo could not be captured.' });
    }
  }

  function pickMimeType() {
    if (!window.MediaRecorder || !MediaRecorder.isTypeSupported) return '';
    var candidates = ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    for (var i = 0; i < candidates.length; i += 1) {
      try { if (MediaRecorder.isTypeSupported(candidates[i])) return candidates[i]; } catch (e) { /* ignore */ }
    }
    return '';
  }

  function startRecording() {
    if (recording && recording.state !== 'inactive') return;
    if (!window.MediaRecorder || !canvas.captureStream) {
      post({ type: 'error', code: 'recording_unsupported', message: 'Video recording is not supported in this WebView.' });
      return;
    }
    try {
      var outStream = canvas.captureStream(30);
      var mime = pickMimeType();
      var options = { videoBitsPerSecond: 3200000 };
      if (mime) options.mimeType = mime;
      recording = new MediaRecorder(outStream, options);
      recordMime = recording.mimeType || mime || 'video/webm';
      recordChunks = [];
      recording.ondataavailable = function (event) {
        if (event.data && event.data.size) recordChunks.push(event.data);
      };
      recording.onstop = async function () {
        var durationMs = Date.now() - recordStarted;
        var type = recordMime;
        var chunks = recordChunks.slice();
        recording = null;
        recordChunks = [];
        post({ type: 'recording', active: false });
        try {
          var blob = new Blob(chunks, { type: type });
          var buffer = await blob.arrayBuffer();
          var base64 = arrayBufferToBase64(buffer);
          post({ type: 'capture', media: 'video', base64: base64, mime: type, durationMs: durationMs, width: W, height: H });
        } catch (e) {
          post({ type: 'error', code: 'video_failed', message: 'The video could not be saved.' });
        }
      };
      recording.onerror = function () {
        recording = null;
        post({ type: 'recording', active: false });
        post({ type: 'error', code: 'recording_error', message: 'Video recording failed.' });
      };
      recordStarted = Date.now();
      recording.start(250);
      post({ type: 'recording', active: true });
    } catch (e) {
      recording = null;
      post({ type: 'error', code: 'recording_failed', message: 'Video recording could not start.' });
    }
  }

  function stopRecording() {
    if (!recording || recording.state === 'inactive') return;
    try { recording.stop(); } catch (e) { /* ignore */ }
  }

  async function switchCamera(nextFacing) {
    if (switching || destroyed) return;
    switching = true;
    try {
      stopEngine();
      await openStream(nextFacing);
      if (!destroyed) initEngine();
    } catch (error) {
      setStatus(cameraErrorText(error));
      post({ type: 'error', code: 'camera_failed', message: cameraErrorText(error) });
    } finally {
      switching = false;
    }
  }

  async function boot() {
    setStatus('Starting camera…', false);
    try {
      initMask3d();
      await openStream(facing);
      if (destroyed) return;
      startLoop();
      initEngine();
    } catch (error) {
      setStatus(cameraErrorText(error), false);
      post({ type: 'error', code: 'camera_failed', message: cameraErrorText(error) });
    }
  }

  function onMessage(event) {
    var data = event && event.data;
    if (typeof data === 'string') {
      try { data = JSON.parse(data); } catch (e) { return; }
    }
    if (!data || !data.type) return;
    if (data.type === 'switchCamera') switchCamera(data.facing);
    else if (data.type === 'capturePhoto') capturePhoto();
    else if (data.type === 'startRecording') startRecording();
    else if (data.type === 'stopRecording') stopRecording();
    else if (data.type === 'cleanup') cleanup();
  }
  window.addEventListener('message', onMessage);
  document.addEventListener('message', onMessage);
  window.__arCapturePhoto = capturePhoto;
  window.__arStartRecording = startRecording;
  window.__arStopRecording = stopRecording;
  window.__arSwitchCamera = switchCamera;
  window.__arCleanup = cleanup;

  boot();
})();
`;
