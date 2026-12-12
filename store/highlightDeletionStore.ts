import { create } from 'zustand';
import { deleteHighlight } from '@/lib/highlightApi';

type HighlightDeletionState = {
  hiddenIds: string[];
  remove: (id: string) => Promise<boolean>;
};

/** Keep highlights hidden during a request and after a successful deletion. */
export const useHighlightDeletionStore = create<HighlightDeletionState>((set, get) => ({
  hiddenIds: [],
  remove: async (id) => {
    if (get().hiddenIds.includes(id)) return false;
    set((state) => ({ hiddenIds: [...state.hiddenIds, id] }));
    try {
      await deleteHighlight(id);
      return true;
    } catch {
      set((state) => ({ hiddenIds: state.hiddenIds.filter((item) => item !== id) }));
      return false;
    }
  },
}));
