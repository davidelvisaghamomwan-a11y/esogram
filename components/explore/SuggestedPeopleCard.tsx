/**
 * Suggested for you, the horizontal section inside the Explore wall.
 * It now uses the shared store and the same 160 px cards as Feed and Profile.
 * Explore preferences can still snooze the section for this session.
 */
import { SuggestedSection } from '@/components/suggested/SuggestedSection';
import { useExploreStore } from '@/store/exploreStore';

export function SuggestedPeopleCard() {
  const snoozed = useExploreStore((state) => state.snoozeSuggested);
  if (snoozed) return null;
  return <SuggestedSection variant="explore" />;
}
