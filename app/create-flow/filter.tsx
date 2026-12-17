/**
 * Filters / Edit step of the new Post flow — /create-flow/filter
 *
 * Reads the one selected photo + crop data from the PostFlow draft. Back goes
 * to Crop; Done saves filter + edits and opens the Caption page.
 */
import PostFilter from '@/src/screens/PostFilter';

export default function CreateFlowFilterRoute() {
  return <PostFilter />;
}
