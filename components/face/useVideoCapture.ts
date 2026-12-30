/**
 * React hook for video capture with filters.
 * Records canvas output as video using MediaRecorder.
 */
import { useRef, useCallback, useState } from 'react';

interface UseVideoCaptureOptions {
  /** Canvas element to capture */
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  /** Video frame rate (default: 30) */
  fps?: number;
  /** Video bitrate (default: 2.5 Mbps) */
  bitrate?: number;
}

interface UseVideoCaptureResult {
  /** Start recording */
  startCapture: () => void;
  /** Stop recording and get video blob */
  stopCapture: () => Promise<Blob | null>;
  /** Whether currently recording */
  isRecording: boolean;
  /** Recording duration in seconds */
  duration: number;
  /** Error message if any */
  error: string | null;
}

export function useVideoCapture({
  canvasRef,
  fps = 30,
  bitrate = 2500000,
}: UseVideoCaptureOptions): UseVideoCaptureResult {
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const animationRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);
  const [isRecording, setIsRecording] = useState(false);
  const [duration, setDuration] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const startCapture = useCallback(() => {
    if (!canvasRef.current) {
      setError('Canvas not available');
      return;
    }

    if (isRecording) {
      setError('Already recording');
      return;
    }

    try {
      const canvas = canvasRef.current;
      
      // Get canvas stream
      const stream = canvas.captureStream(fps);
      
      // Check MediaRecorder support
      if (!MediaRecorder.isTypeSupported('video/webm;codecs=vp9')) {
        if (!MediaRecorder.isTypeSupported('video/webm;codecs=vp8')) {
          setError('MediaRecorder not supported in this browser');
          return;
        }
      }

      // Create MediaRecorder
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm;codecs=vp8';

      const mediaRecorder = new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond: bitrate,
      });

      // Handle data
      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      // Handle stop
      mediaRecorder.onstop = () => {
        setIsRecording(false);
        stream.getTracks().forEach((track) => track.stop());
      };

      // Handle error
      mediaRecorder.onerror = (event) => {
        setError('Recording failed');
        setIsRecording(false);
      };

      // Start recording
      mediaRecorder.start(100); // Collect data every 100ms
      mediaRecorderRef.current = mediaRecorder;
      chunksRef.current = [];
      startTimeRef.current = Date.now();
      setIsRecording(true);
      setError(null);

      // Update duration
      const updateDuration = () => {
        if (mediaRecorderRef.current?.state === 'recording') {
          const elapsed = (Date.now() - startTimeRef.current) / 1000;
          setDuration(elapsed);
          animationRef.current = requestAnimationFrame(updateDuration);
        }
      };
      animationRef.current = requestAnimationFrame(updateDuration);

    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start recording');
      setIsRecording(false);
    }
  }, [canvasRef, fps, bitrate, isRecording]);

  const stopCapture = useCallback(async (): Promise<Blob | null> => {
    return new Promise((resolve) => {
      if (!mediaRecorderRef.current || mediaRecorderRef.current.state !== 'inactive') {
        resolve(null);
        return;
      }

      // Stop animation
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
        animationRef.current = null;
      }

      // Handle stop
      mediaRecorderRef.current.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: 'video/webm' });
        chunksRef.current = [];
        mediaRecorderRef.current = null;
        setIsRecording(false);
        setDuration(0);
        resolve(blob);
      };

      // Stop recording
      mediaRecorderRef.current.stop();
    });
  }, []);

  return {
    startCapture,
    stopCapture,
    isRecording,
    duration,
    error,
  };
}