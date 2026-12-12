import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import { useCallback, useState } from 'react';
import { useProfileStore } from '@/store/profileStore';

/** Scope data to the signed-in viewer and refresh it on every visit. */
export function useHighlightData<T>(key: string | null, load: () => Promise<T>) {
  const viewer = useProfileStore((state) => state.me);
  const scope = JSON.stringify([viewer, key]);
  const focused = useIsFocused();
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{ scope: string; version: number; data?: T; error?: boolean }>();
  const reload = useCallback(() => setVersion((value) => value + 1), []);
  useFocusEffect(useCallback(() => {
    if (!key) return;
    let active = true;
    setResult(undefined);
    void load().then(
      (data) => { if (active) setResult({ scope, version, data }); },
      () => { if (active) setResult({ scope, version, error: true }); }
    );
    return () => { active = false; };
  }, [key, load, scope, version]));
  const current = key && focused && result?.scope === scope && result.version === version ? result : undefined;
  return { data: current?.data, error: current?.error === true, loading: Boolean(key && !current), reload };
}
