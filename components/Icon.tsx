import { Image, type StyleProp, type ImageStyle } from 'react-native';

/**
 * The app icons are PNGs drawn from one 24-pixel grid, so they look the same on
 * Android and on the web build. Each is white, and `tintColor` colours it.
 */
export type IconName =
  | 'heart'
  | 'heart-filled'
  | 'comment'
  | 'share'
  | 'bookmark'
  | 'bookmark-filled'
  | 'more'
  | 'home'
  | 'home-filled'
  | 'search'
  | 'create'
  | 'create-filled'
  | 'reels'
  | 'reels-filled'
  | 'volume-on'
  | 'volume-off'
  | 'play'
  | 'pause'
  | 'verified';

const SOURCES: Record<IconName, number> = {
  'heart': require('@/assets/images/icons/heart.png'),
  'heart-filled': require('@/assets/images/icons/heart-filled.png'),
  'comment': require('@/assets/images/icons/comment.png'),
  'share': require('@/assets/images/icons/share.png'),
  'bookmark': require('@/assets/images/icons/bookmark.png'),
  'bookmark-filled': require('@/assets/images/icons/bookmark-filled.png'),
  'more': require('@/assets/images/icons/more.png'),
  'home': require('@/assets/images/icons/home.png'),
  'home-filled': require('@/assets/images/icons/home-filled.png'),
  'search': require('@/assets/images/icons/search.png'),
  'create': require('@/assets/images/icons/create.png'),
  'create-filled': require('@/assets/images/icons/create-filled.png'),
  'reels': require('@/assets/images/icons/reels.png'),
  'reels-filled': require('@/assets/images/icons/reels-filled.png'),
  'volume-on': require('@/assets/images/icons/volume-on.png'),
  'volume-off': require('@/assets/images/icons/volume-off.png'),
  'play': require('@/assets/images/icons/play.png'),
  'pause': require('@/assets/images/icons/pause.png'),
  'verified': require('@/assets/images/icons/verified.png'),
};

type Props = {
  name: IconName;
  size?: number;
  color?: string;
  style?: StyleProp<ImageStyle>;
};

export function Icon({ name, size = 24, color = '#FFFFFF', style }: Props) {
  return (
    <Image
      source={SOURCES[name]}
      style={[{ width: size, height: size, tintColor: color }, style]}
      resizeMode="contain"
    />
  );
}
