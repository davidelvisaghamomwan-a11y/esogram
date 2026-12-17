/**
 * Audience — /create/audience (new Post flow, MAIN)
 *
 * The old audience option sheet in PostCaption is gone. This route renders the
 * new white Audience screen: Everyone, Close Friends, Only Me with radio
 * selection and Done.
 */
import Audience from '@/src/screens/Audience';

export default function AudienceRoute() {
  return <Audience />;
}
