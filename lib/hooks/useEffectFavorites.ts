import { useEffect, useRef, useState } from 'react';
import { getCameraEffectFavorites, toggleCameraEffectFavorite } from '@/lib/cameraEffectFavorites';

/** Camera and editor read the same saved effects when their picker opens. */
export function useEffectFavorites() {
  const [favorites, setFavorites] = useState<string[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const pending = useRef(true);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    let current = true;
    getCameraEffectFavorites().then((ids) => {
      if (current) setFavorites(ids);
    }).catch(() => {
      if (current) setError('Could not load your saved effects.');
    }).finally(() => {
      if (current) {
        pending.current = false;
        setBusy(false);
      }
    });
    return () => { current = false; mounted.current = false; };
  }, []);

  const toggle = async (id: string) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      const next = await toggleCameraEffectFavorite(id);
      if (mounted.current) setFavorites(next);
    } catch {
      if (mounted.current) setError('Could not save your favorites. Try again.');
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  return { favorites, busy, error, toggle };
}
