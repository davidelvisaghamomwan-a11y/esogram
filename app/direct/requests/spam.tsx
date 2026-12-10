/**
 * Spam requests — instaclone://direct/requests/spam
 * https://instaclone.app/direct/requests/spam
 *
 * Same list as /direct/requests, on the Spam tab. The filter hides these from
 * the inbox, sends no push and adds no badge; this screen is where you review
 * them. "Not spam" moves a row back to Requests.
 */
import { RequestsScreen } from '@/components/dm/RequestsScreen';

export default function SpamRequestsRoute() {
  return <RequestsScreen initialTab="spam" />;
}
