/**
 * The older name for the shared avatar.
 *
 * Every screen now uses `EsogramAvatar` (a cached photo, then a readable letter
 * circle on red). This wrapper keeps the many existing `<Avatar />` call sites
 * on the same behaviour, so a photo shows up in all of them at once.
 */
import { EsogramAvatar } from './EsogramAvatar';
import type { MediaSource } from '@/lib/feed';

type Props = {
  /** Avatar URL or bundled asset. Empty shows the initial instead. */
  source?: MediaSource | null;
  /** Username, used for the initial when there is no photo. */
  name?: string;
  /** Square edge in pixels; the corner radius follows it. */
  size?: number;
  /** Extra styles (borders, margins). Width and height win over `size`. */
  style?: object;
};

export function Avatar({ source, name, size = 32, style }: Props) {
  return <EsogramAvatar imageUrl={source} username={name} size={size} style={style} />;
}
