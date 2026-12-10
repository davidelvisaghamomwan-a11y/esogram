/**
 * Message requests — instaclone://direct/requests
 * https://instaclone.app/direct/requests
 *
 * A person you do not follow can send one request. It stays here, away from the
 * inbox, until you accept it. Tabs: All Requests / Spam / Hidden.
 */
import { RequestsScreen } from '@/components/dm/RequestsScreen';

export default function RequestsRoute() {
  return <RequestsScreen initialTab="all" />;
}
