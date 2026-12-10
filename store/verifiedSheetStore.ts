/**
 * One verified-account sheet for the whole app.
 *
 * Any tick can open it, including ticks inside a line of text where a Modal
 * child would be invalid. The host sits in `app/_layout.tsx`, above every route.
 */
import { create } from 'zustand';

type VerifiedSheetState = {
  username: string | null;
  open: (username: string) => void;
  close: () => void;
};

export const useVerifiedSheetStore = create<VerifiedSheetState>((set) => ({
  username: null,
  open: (username) => set({ username }),
  close: () => set({ username: null }),
}));
