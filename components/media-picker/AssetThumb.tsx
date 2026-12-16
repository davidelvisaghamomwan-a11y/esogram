/**
 * AssetThumb — the still frame of one gallery tile.
 *
 * A photo is drawn from its own uri. A video has no poster in
 * expo-media-library, so its frame is made once with expo-video-thumbnails and
 * cached by uri. When the frame cannot be loaded, a clear fallback icon is
 * shown instead of a blank tile.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import type { PickerAsset } from '@/lib/mediaPickerData';

export function AssetThumb({ asset }: { asset: PickerAsset }) {
  const [uri, setUri] = useState(asset.thumbnail ?? (asset.type === 'image' ? asset.uri : ''));
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setUri(asset.thumbnail ?? (asset.type === 'image' ? asset.uri : ''));
    setFailed(false);
  }, [asset.id, asset.thumbnail, asset.type, asset.uri]);

  // A video with no poster: ask the platform thumbnailer for a frame.
  useEffect(() => {
    if (uri || asset.type !== 'video') return;
    let alive = true;
    (async () => {
      try {
        const mod = await import('expo-video-thumbnails');
        const result = await mod.getThumbnailAsync(asset.uri, { time: 0 });
        if (alive) setUri(result.uri);
      } catch {
        if (alive) setFailed(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [asset.type, asset.uri, uri]);

  if (!uri || failed) {
    return (
      <View style={styles.fallback}>
        <Ionicons
          name={asset.type === 'video' ? 'videocam-outline' : 'image-outline'}
          size={22}
          color="#8E8E8E"
        />
      </View>
    );
  }

  return (
    <Image
      source={{ uri }}
      style={styles.image}
      resizeMode="cover"
      onError={() => setFailed(true)}
    />
  );
}

const styles = StyleSheet.create({
  image: { width: '100%', height: '100%' },
  fallback: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#262626',
  },
});

export default AssetThumb;
