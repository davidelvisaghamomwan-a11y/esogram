/**
 * Profile viewer context.
 *
 * A profile grid tap opens a viewer inside the profile screen. While that
 * viewer is active, cards, headers and media must stay inside the profile:
 * profile links do nothing, comments open as a sheet, and only the audio page
 * may open as an external route (with the viewer reopened on return).
 */
import { createContext, useContext } from 'react';

export type ProfileViewerContextValue = {
  active: boolean;
  ownerUsername?: string;
  /** Close the viewer before an external page opens; Profile reopens it on return. */
  beforeLeave?: () => void;
};

export const ProfileViewerContext = createContext<ProfileViewerContextValue>({ active: false });

export function useProfileViewer(): ProfileViewerContextValue {
  return useContext(ProfileViewerContext);
}
