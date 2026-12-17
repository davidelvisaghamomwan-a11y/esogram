/**
 * Select date — /create/select-date (new Post flow, MAIN)
 *
 * Opened from the "Select date" row on Schedule this post. The old inline
 * calendar inside SchedulePost is gone; this route renders the new white
 * SelectDate screen (month header, weekdays, calendar grid, Selected pill,
 * Confirm Date button).
 */
import SelectDate from '@/src/screens/SelectDate';

export default function SelectDateRoute() {
  return <SelectDate />;
}
