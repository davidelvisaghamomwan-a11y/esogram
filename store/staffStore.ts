/**
 * Whether the signed-in account is the administrator or a platform moderator.
 *
 * The answer comes from the Worker (`GET /api/moderation/access`), which
 * checks the verified Firebase identity and the `platform_moderators` table. The
 * app never grants staff rights from a cached email or username.
 *
 * One check per session is enough: the card list asks once, and every card
 * reads the same answer.
 */
import { create } from 'zustand';

type StaffState = {
  /** null until the Worker has answered. */
  hasAccess: boolean | null;
  isAdmin: boolean;
  check: () => Promise<boolean>;
  /** Called on sign-out, so the next account asks again. */
  reset: () => void;
};

let pending: Promise<boolean> | null = null;

export const useStaffStore = create<StaffState>((set, get) => ({
  hasAccess: null,
  isAdmin: false,

  check: async () => {
    const known = get().hasAccess;
    if (known !== null) return known;
    if (pending) return pending;
    pending = (async () => {
      try {
        // Imported here so this module stays free of a cycle with lib/api.
        const { apiRequest } = await import('@/lib/api');
        const data = await apiRequest<{ has_access?: boolean; is_admin?: boolean }>('/api/moderation/access');
        const allowed = data?.has_access === true;
        set({ hasAccess: allowed, isAdmin: allowed && Boolean(data?.is_admin) });
        return allowed;
      } catch {
        set({ hasAccess: false, isAdmin: false });
        return false;
      }
    })();
    try {
      return await pending;
    } finally {
      pending = null;
    }
  },

  reset: () => set({ hasAccess: null, isAdmin: false }),
}));
