/**
 * /create/caption — now the NEW Caption / Share page for Post.
 *
 * The old Caption design is gone from this route. Reel captions live at
 * /create/reel/caption. Sub-screens (Tag people, Add location, Add music,
 * Advanced settings) return here, and PostCaption reads/writes createStore.
 */
import PostCaption from '@/src/screens/PostCaption';

export default function CreateCaptionRoute() {
  return <PostCaption />;
}
