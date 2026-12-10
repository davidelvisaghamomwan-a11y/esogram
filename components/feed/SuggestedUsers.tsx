/**
 * Backwards-compatible Feed wrapper. The real component is
 * `components/suggested/SuggestedSection.tsx`; this export keeps older imports
 * working while the Feed uses the same store and cards.
 */
import { SuggestedSection } from '@/components/suggested/SuggestedSection';

export function SuggestedUsers() {
  return <SuggestedSection variant="feed" />;
}
