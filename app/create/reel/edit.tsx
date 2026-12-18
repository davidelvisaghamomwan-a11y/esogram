import { useEffect } from 'react';
import { createRouterNavigation } from '@/src/navigation/createFlow';
import { peekReelDraft } from '@/src/navigation/reelDraft';
import { useCreateStore } from '@/store/createStore';

/** Older links still carry their source in the Reel draft. */
export default function OpenReelInStudio() {
  useEffect(() => {
    const navigation = createRouterNavigation();
    const draft = peekReelDraft();
    const media = useCreateStore.getState().media[0];
    const uri = draft.video || media?.uri;
    if (!uri) return navigation.replace('Camera', { mode: 'reel' });
    const type = !draft.video && media?.type === 'image' ? 'photo' : 'video';
    const duration = draft.video ? draft.duration : media?.duration;
    navigation.replace('Editor', {
      type: type === 'photo' ? 'post' : 'reel',
      speed: draft.video ? draft.speed : 1,
      assets: [{ uri, id: uri, type, width: media?.width ?? 0, height: media?.height ?? 0,
        duration: duration || 15, trim: draft.video && draft.trim.end > draft.trim.start ? draft.trim : undefined }],
    });
  }, []);
  return null;
}
