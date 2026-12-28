import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import * as FileSystem from 'expo-file-system/legacy';
import { buildArEffectsHtml } from '@/lib/arEffectsRuntime';
import type { ArEffectPackage } from '@/lib/arEffects';

export type AREffectCameraHandle = {
  capturePhoto: () => void;
  startRecording: () => void;
  stopRecording: () => void;
  cleanup: () => void;
};

export type ArCameraCapture = {
  uri: string;
  width: number;
  height: number;
  durationMs?: number;
  mime?: string;
};

type Props = {
  pkg: ArEffectPackage;
  facing: 'front' | 'back';
  style?: StyleProp<ViewStyle>;
  onPhoto: (capture: ArCameraCapture) => void;
  onVideo: (capture: ArCameraCapture) => void;
  onRecordingChange?: (active: boolean) => void;
  onReady?: () => void;
  onTrackingChange?: (tracking: boolean) => void;
  onError?: (message: string) => void;
};

/**
 * Full-screen WebView that runs the downloaded Jeeliz tracker and canvas
 * effect. It only mounts while an effect is active, so selecting another
 * effect or leaving the camera releases the WebView camera and GPU resources.
 */
export const AREffectCamera = forwardRef<AREffectCameraHandle, Props>(function AREffectCamera({
  pkg, facing, style, onPhoto, onVideo, onRecordingChange, onReady, onTrackingChange, onError,
}, ref) {
  const webRef = useRef<WebView>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [ready, setReady] = useState(false);
  const callbacks = useRef({ onPhoto, onVideo, onRecordingChange, onReady, onTrackingChange, onError });
  callbacks.current = { onPhoto, onVideo, onRecordingChange, onReady, onTrackingChange, onError };

  const html = useMemo(() => buildArEffectsHtml({
    manifest: pkg.manifest,
    engineScript: pkg.engineScript,
    engineNetwork: pkg.engineNetwork,
    facing,
  }), [pkg.manifest, pkg.engineScript, pkg.engineNetwork, facing]);

  const send = useCallback((message: Record<string, unknown>) => {
    if (Platform.OS === 'web') {
      try { iframeRef.current?.contentWindow?.postMessage(JSON.stringify(message), '*'); } catch { /* view not ready */ }
      return;
    }
    try { webRef.current?.postMessage(JSON.stringify(message)); } catch { /* view not ready */ }
    try {
      const command = message.type === 'capturePhoto' ? '__arCapturePhoto'
        : message.type === 'startRecording' ? '__arStartRecording'
          : message.type === 'stopRecording' ? '__arStopRecording'
            : message.type === 'cleanup' ? '__arCleanup' : '';
      if (command) webRef.current?.injectJavaScript(`try{window.${command}&&window.${command}();}catch(e){}true;`);
    } catch { /* view not ready */ }
  }, []);

  useImperativeHandle(ref, () => ({
    capturePhoto: () => send({ type: 'capturePhoto' }),
    startRecording: () => send({ type: 'startRecording' }),
    stopRecording: () => send({ type: 'stopRecording' }),
    cleanup: () => send({ type: 'cleanup' }),
  }), [send]);

  useEffect(() => () => {
    try {
      if (Platform.OS === 'web') iframeRef.current?.contentWindow?.postMessage(JSON.stringify({ type: 'cleanup' }), '*');
      else webRef.current?.injectJavaScript('try{window.__arCleanup&&window.__arCleanup();}catch(e){}true;');
    } catch { /* ignore */ }
  }, []);

  const saveCapture = useCallback(async (message: Record<string, unknown>) => {
    const media = message.media;
    const width = Number(message.width) || 720;
    const height = Number(message.height) || 1280;
    try {
      if (media === 'photo') {
        const dataUrl = typeof message.dataUrl === 'string' ? message.dataUrl : '';
        const comma = dataUrl.indexOf(',');
        if (comma < 0) throw new Error('The photo did not contain image data.');
        const base64 = dataUrl.slice(comma + 1);
        if (Platform.OS === 'web') {
          callbacks.current.onPhoto({ uri: dataUrl, width, height });
          return;
        }
        const base = FileSystem.cacheDirectory ?? FileSystem.documentDirectory;
        if (!base) throw new Error('Camera storage is unavailable.');
        const uri = `${base}ar-effect-${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`;
        await FileSystem.writeAsStringAsync(uri, base64, { encoding: FileSystem.EncodingType.Base64 });
        callbacks.current.onPhoto({ uri, width, height });
        return;
      }
      if (media === 'video') {
        const base64 = typeof message.base64 === 'string' ? message.base64 : '';
        if (!base64) throw new Error('The video did not contain any data.');
        const mime = typeof message.mime === 'string' ? message.mime : 'video/webm';
        const durationMs = Number(message.durationMs) || 0;
        if (Platform.OS === 'web') {
          callbacks.current.onVideo({ uri: `data:${mime};base64,${base64}`, width, height, durationMs, mime });
          return;
        }
        const base = FileSystem.cacheDirectory ?? FileSystem.documentDirectory;
        if (!base) throw new Error('Camera storage is unavailable.');
        const extension = /mp4/i.test(mime) ? 'mp4' : 'webm';
        const uri = `${base}ar-effect-${Date.now()}-${Math.random().toString(36).slice(2)}.${extension}`;
        await FileSystem.writeAsStringAsync(uri, base64, { encoding: FileSystem.EncodingType.Base64 });
        callbacks.current.onVideo({ uri, width, height, durationMs, mime });
      }
    } catch (error) {
      callbacks.current.onError?.(error instanceof Error ? error.message : 'The capture could not be saved.');
    }
  }, []);

  const onMessage = useCallback((event: WebViewMessageEvent) => {
    let message: Record<string, unknown>;
    try {
      message = JSON.parse(event.nativeEvent.data) as Record<string, unknown>;
    } catch {
      return;
    }
    const type = message.type;
    if (type === 'tracking') {
      if (message.ready) {
        setReady(true);
        callbacks.current.onTrackingChange?.(true);
        callbacks.current.onReady?.();
      }
      return;
    }
    if (type === 'camera') {
      callbacks.current.onReady?.();
      return;
    }
    if (type === 'recording') {
      callbacks.current.onRecordingChange?.(Boolean(message.active));
      return;
    }
    if (type === 'capture') {
      void saveCapture(message);
      return;
    }
    if (type === 'error') {
      if (typeof message.code === 'string' && message.code.startsWith('engine_')) {
        callbacks.current.onTrackingChange?.(false);
        if (typeof message.message === 'string') callbacks.current.onError?.(message.message);
      } else if (typeof message.message === 'string') {
        callbacks.current.onError?.(message.message);
      }
    }
  }, [saveCapture]);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const onWindowMessage = (event: MessageEvent) => {
      if (event.source !== iframeRef.current?.contentWindow) return;
      const data = typeof event.data === 'string' ? event.data : JSON.stringify(event.data);
      if (!data) return;
      onMessage({ nativeEvent: { data } } as WebViewMessageEvent);
    };
    window.addEventListener('message', onWindowMessage);
    return () => window.removeEventListener('message', onWindowMessage);
  }, [onMessage]);

  if (Platform.OS === 'web') {
    return (
      <View style={[styles.root, style]}>
        <iframe
          ref={iframeRef}
          title="AR effect camera"
          srcDoc={html}
          allow="camera; microphone; autoplay"
          style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', border: 0, background: '#000', pointerEvents: 'none' }}
        />
        {!ready ? (
          <View pointerEvents="none" style={styles.loading}>
            <ActivityIndicator color="#fff" />
          </View>
        ) : null}
      </View>
    );
  }

  return (
    <View style={[styles.root, style]}>
      <WebView
        ref={webRef}
        source={{ html, baseUrl: 'https://app.esogram.com/ar-effect' }}
        originWhitelist={['*']}
        javaScriptEnabled
        domStorageEnabled
        scrollEnabled={false}
        bounces={false}
        overScrollMode="never"
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        mediaCapturePermissionGrantType="grant"
        androidLayerType="hardware"
        mixedContentMode="always"
        pointerEvents="none"
        onMessage={onMessage}
        onError={() => {
          callbacks.current.onTrackingChange?.(false);
          callbacks.current.onError?.('The AR effect view could not load.');
        }}
        onHttpError={() => {
          callbacks.current.onTrackingChange?.(false);
          callbacks.current.onError?.('The AR effect view could not load.');
        }}
        style={styles.web}
        containerStyle={styles.web}
      />
      {!ready ? (
        <View pointerEvents="none" style={styles.loading}>
          <ActivityIndicator color="#fff" />
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFillObject, backgroundColor: '#000' },
  web: { flex: 1, backgroundColor: '#000' },
  loading: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  fallback: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', backgroundColor: '#000', paddingHorizontal: 28 },
  fallbackText: { color: '#fff', fontSize: 14, fontWeight: '600', textAlign: 'center', lineHeight: 20 },
});
