/**
 * Sponsored account icon: the advertiser's uploaded logo, or the Esogram mark.
 * It never falls back to a personal profile picture.
 */
import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import { AD_COLORS } from '@/config/ads';

const DEFAULT_MARK = require('@/assets/images/esogram-mark.png');

type Props = {
  uri?: string | null;
  size?: number;
  bordered?: boolean;
};

export function AdvertiserAvatar({ uri, size = 38, bordered = false }: Props) {
  const logo = typeof uri === 'string' && uri.trim() ? uri.trim() : null;
  const shape = { width: size, height: size, borderRadius: size / 2 };
  return (
    <View style={[styles.wrap, shape, bordered && styles.bordered]}>
      <Image
        source={logo ? { uri: logo } : DEFAULT_MARK}
        style={shape}
        contentFit={logo ? 'cover' : 'contain'}
        cachePolicy="memory-disk"
        transition={100}
        accessibilityLabel="Advertiser logo"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: AD_COLORS.mediaBg,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bordered: {
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
});
