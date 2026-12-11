/**
 * Hidden requests — esogram://direct/requests/hidden
 * https://esogram.app/direct/requests/hidden
 *
 * Requests you hid with Hide. They stay out of Requests and out of the badge,
 * and nothing notifies you about them. Unhide puts one back in Requests.
 */
import { RequestsScreen } from '@/components/dm/RequestsScreen';

export default function HiddenRequestsRoute() {
  return <RequestsScreen initialTab="hidden" />;
}
