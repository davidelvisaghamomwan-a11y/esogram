/**
 * Filters / Edit step of the new Post flow — /create-flow/filter
 *
 * Reads the one selected photo + crop data from the PostFlow draft. Back goes
 * to Crop; Done saves filter + edits and opens the Caption page.
 */
import { useEffect } from 'react';
import PostFilter from '@/src/screens/PostFilter';
import { track } from '@/lib/diagnostics';

export default function CreateFlowFilterRoute() {
  useEffect(() => { track('filter_opened'); }, []);
  return <PostFilter />;
}
