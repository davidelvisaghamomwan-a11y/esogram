/**
 * One guard for every action a restricted account cannot do.
 *
 * Call it before the mutation, not before opening a screen:
 *   if (!guardRestrictedAction('like')) return;
 *
 * The guard writes a toast and plays a warning haptic. The global
 * `RestrictedToast` shakes, so the tap has feedback on every screen.
 */
import type { RestrictedAction } from '@/data/mockSuspended';
import { useSuspendedStore } from '@/store/suspendedStore';

export function guardRestrictedAction(action: RestrictedAction): boolean {
  const store = useSuspendedStore.getState();
  if (!store.isActionBlocked(action)) return true;
  store.showActionRestricted(action);
  return false;
}

/** Reads the reactive blocked state in a component. */
export function useRestrictedActionBlocked(action: RestrictedAction): boolean {
  return useSuspendedStore((state) => {
    if (state.status !== 'restricted' || state.preview || !state.restrictedInfo) return false;
    return state.restrictedInfo.blockedActions.includes(action);
  });
}
