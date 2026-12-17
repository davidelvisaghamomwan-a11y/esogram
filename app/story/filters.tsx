/**
 * Story filters — /story/filters (new Story flow, MAIN).
 *
 * Opened from the Filter tool in the Story Editor. The old filter chips in the
 * Editor are replaced by the new StoryFilters screen: empty user photo
 * placeholder, filter overlay on top, black bottom sheet with the six filter
 * circles, intensity slider, and a blue Done button.
 */
import StoryFilters from '@/src/screens/StoryFilters';

export default function StoryFiltersRoute() {
  return <StoryFilters />;
}
