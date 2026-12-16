/**
 * Add location — /create/add-location (new Post flow, MAIN)
 *
 * The old Add location design is gone from this route. It now renders the new
 * white AddLocation screen: search bar, location rows, single selection with
 * blue highlight/checkmark, Done saves to the Caption page, Back cancels.
 */
import AddLocation from '@/src/screens/AddLocation';

export default function AddLocationRoute() {
  return <AddLocation />;
}
