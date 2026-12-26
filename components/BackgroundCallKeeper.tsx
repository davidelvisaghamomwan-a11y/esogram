/**
 * Root watcher that keeps an active call alive when the user switches apps or
 * minimises the call stage. It is separate from CallStage so the keep-alive
 * lasts while the call is active on any screen.
 */
import { useEffect } from 'react';
import { configureCallAudio } from '@/lib/backgroundAudio';
import { startBackgroundWork } from '@/lib/backgroundWork';
import { useCallStore } from '@/store/callStore';

export function BackgroundCallKeeper() {
  const call = useCallStore((state) => state.currentCall);
  const active = Boolean(
    call && (call.status === 'calling' || call.status === 'ringing' || call.status === 'connected')
  );
  const callId = call?.id;

  useEffect(() => {
    if (!active) return;
    void configureCallAudio();
    const release = startBackgroundWork(
      'call',
      call?.status === 'connected' ? 'Call in progress' : 'Calling…',
      call?.username ? `${call.username} · voice stays on in the background` : undefined
    );
    return () => release();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, callId]);

  return null;
}
