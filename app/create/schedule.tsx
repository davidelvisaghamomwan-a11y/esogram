/**
 * Schedule this post — /create/schedule (new Post flow, MAIN)
 *
 * The old schedule screen (PostSchedule) is deleted. This route renders the new
 * white SchedulePost screen: Select date, Select time, gray preview square,
 * live "Your post will be published on ..." text, blue Schedule button.
 */
import SchedulePost from '@/src/screens/SchedulePost';

export default function SchedulePostRoute() {
  return <SchedulePost />;
}
