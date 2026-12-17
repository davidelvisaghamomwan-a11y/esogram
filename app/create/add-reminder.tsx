/**
 * Add reminder — /create/add-reminder (new Post flow, MAIN)
 *
 * The old reminder sheet in PostCaption is gone. This route renders the new
 * white AddReminder screen: event name, date + time picker (no past dates),
 * 1 day / 1 hour / 30 minutes before, and a blue Set Reminder button.
 */
import AddReminder from '@/src/screens/AddReminder';

export default function AddReminderRoute() {
  return <AddReminder />;
}
