/**
 * Browser video recording for the camera on web. Native uses expo-camera, but
 * expo-camera web does not implement recordAsync. This helper records the
 * preview stream (or a fresh camera stream) with MediaRecorder and returns a
 * local blob URL that the editor and upload code already understand.
 */
export type WebCameraCapture = {
  uri: string;
  mime: string;
  durationMs: number;
};

export type WebCameraRecording = {
  promise: Promise<WebCameraCapture | null>;
  stop: () => void;
  cancel: () => void;
};

function pickMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported) return '';
  const candidates = [
    'video/mp4;codecs=avc1.42E01E',
    'video/mp4',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {
      // Try the next type.
    }
  }
  return '';
}

export function isWebCameraRecordingSupported(): boolean {
  return typeof navigator !== 'undefined'
    && Boolean(navigator.mediaDevices?.getUserMedia)
    && typeof MediaRecorder !== 'undefined';
}

export async function startWebCameraRecording(input: {
  facing: 'front' | 'back';
  video?: HTMLVideoElement | null;
  maxDurationMs?: number;
}): Promise<WebCameraRecording> {
  if (!isWebCameraRecordingSupported()) {
    throw new Error('Video recording is not supported in this browser.');
  }
  const tracks: MediaStreamTrack[] = [];
  let fallbackStream: MediaStream | null = null;
  let audioStream: MediaStream | null = null;
  let capturedStream: MediaStream | null = null;

  const preview = input.video;
  const captureFromPreview = preview && typeof (preview as HTMLVideoElement & { captureStream?: () => MediaStream }).captureStream === 'function';
  if (captureFromPreview) {
    try {
      capturedStream = (preview as HTMLVideoElement & { captureStream: () => MediaStream }).captureStream();
      tracks.push(...capturedStream.getVideoTracks());
    } catch {
      capturedStream = null;
    }
  }
  if (!tracks.length) {
    fallbackStream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: input.facing === 'front' ? 'user' : 'environment',
        width: { ideal: 1080 },
        height: { ideal: 1920 },
      },
      audio: false,
    });
    tracks.push(...fallbackStream.getVideoTracks());
  }
  if (!tracks.length) {
    fallbackStream?.getTracks().forEach((track) => track.stop());
    capturedStream?.getTracks().forEach((track) => track.stop());
    throw new Error('No camera video is available to record.');
  }
  try {
    audioStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    tracks.push(...audioStream.getAudioTracks());
  } catch {
    audioStream = null;
  }

  const stream = new MediaStream(tracks);
  const mime = pickMimeType();
  let recorder: MediaRecorder;
  try {
    recorder = mime
      ? new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 3200000 })
      : new MediaRecorder(stream);
  } catch {
    stream.getTracks().forEach((track) => track.stop());
    throw new Error('Video recording could not start in this browser.');
  }

  const chunks: Blob[] = [];
  const startedAt = Date.now();
  let stopTimer: ReturnType<typeof setTimeout> | null = null;
  let settled = false;
  let resolvePromise: (value: WebCameraCapture | null) => void = () => {};
  const promise = new Promise<WebCameraCapture | null>((resolve) => { resolvePromise = resolve; });

  const releaseTracks = () => {
    if (stopTimer) { clearTimeout(stopTimer); stopTimer = null; }
    audioStream?.getTracks().forEach((track) => track.stop());
    fallbackStream?.getTracks().forEach((track) => track.stop());
    capturedStream?.getTracks().forEach((track) => track.stop());
  };

  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size) chunks.push(event.data);
  };
  recorder.onerror = () => {
    if (settled) return;
    settled = true;
    releaseTracks();
    resolvePromise(null);
  };
  recorder.onstop = () => {
    if (settled) return;
    settled = true;
    releaseTracks();
    if (!chunks.length) {
      resolvePromise(null);
      return;
    }
    const blob = new Blob(chunks, { type: recorder.mimeType || mime || 'video/webm' });
    resolvePromise({
      uri: URL.createObjectURL(blob),
      mime: blob.type || mime || 'video/webm',
      durationMs: Date.now() - startedAt,
    });
  };

  try {
    recorder.start(250);
  } catch {
    releaseTracks();
    throw new Error('Video recording could not start in this browser.');
  }

  if (Number(input.maxDurationMs) > 0) {
    stopTimer = setTimeout(() => {
      if (recorder.state !== 'inactive') recorder.stop();
    }, Number(input.maxDurationMs));
  }

  return {
    promise,
    stop: () => {
      if (recorder.state !== 'inactive') recorder.stop();
    },
    cancel: () => {
      if (settled) return;
      settled = true;
      releaseTracks();
      try {
        recorder.ondataavailable = null;
        recorder.onstop = null;
        recorder.onerror = null;
        if (recorder.state !== 'inactive') recorder.stop();
      } catch {
        // Recorder already stopped.
      }
      resolvePromise(null);
    },
  };
}
