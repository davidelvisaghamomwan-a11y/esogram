/**
 * Select time — /create/select-time (new Post flow, MAIN)
 *
 * Opened from the "Select time" row on Schedule this post. The old inline time
 * chips inside SchedulePost are gone; this route renders the new white
 * SelectTime screen (Hour / Minute / AM-PM wheels, Selected pill, Confirm Time).
 */
import SelectTime from '@/src/screens/SelectTime';

export default function SelectTimeRoute() {
  return <SelectTime />;
}
