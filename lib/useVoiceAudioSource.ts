import { useEffect, useState } from 'react';
import type { AudioSource } from 'expo-audio';
import { Platform } from 'react-native';
import { API_BASE_URL } from './config';
import { loadSession } from './session';

/** Send credentials only to Esogram's private message media route. */
export function useVoiceAudioSource(uri?: string): AudioSource {
  const privateUri = Boolean(API_BASE_URL && uri?.startsWith(`${API_BASE_URL}/media/message/`));
  const [loaded, setLoaded] = useState<{ uri: string; source: AudioSource } | null>(null);
  useEffect(() => {
    if (!privateUri || !uri) return;
    const controller = new AbortController();
    let objectUrl: string | undefined;
    void (async () => {
      const token = await loadSession();
      if (!token || controller.signal.aborted) return;
      const headers = { Authorization: `Bearer ${token}` };
      if (Platform.OS !== 'web') {
        setLoaded({ uri, source: { uri, headers } });
        return;
      }
      const response = await fetch(uri, { headers, signal: controller.signal, redirect: 'error' });
      if (!response.ok) return;
      const blob = await response.blob();
      if (controller.signal.aborted) return;
      objectUrl = URL.createObjectURL(blob);
      setLoaded({ uri, source: objectUrl });
    })().catch(() => {});
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [privateUri, uri]);
  if (!privateUri) return uri ?? null;
  return loaded?.uri === uri ? loaded?.source ?? null : null;
}
