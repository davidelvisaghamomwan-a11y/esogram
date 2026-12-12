import { Ionicons } from '@expo/vector-icons';
import { useVideoPlayer, VideoView } from 'expo-video';
import { Image, StyleSheet, View } from 'react-native';
import { useTheme } from '@/lib/theme';
import type { CreateMedia } from '@/store/createStore';

export function CreateMediaView({ asset, playVideo, frame }: {
  asset: CreateMedia;
  playVideo?: boolean;
  frame?: { width: number; height: number };
}) {
  const theme = useTheme();
  if (asset.type === 'video') {
    return playVideo ? <VideoPreview key={asset.uri} uri={asset.uri} /> : (
      <View style={[styles.videoIcon, { backgroundColor: theme.mediaBackground }]} accessibilityLabel="Video">
        <Ionicons name="play-circle-outline" size={30} color={theme.overlayText} />
      </View>
    );
  }
  const rotation = frame ? asset.rotation ?? 0 : 0;
  const turned = rotation % 180 !== 0;
  return <Image source={{ uri: asset.uri }} resizeMode="cover"
    style={frame && rotation ? {
      width: turned ? frame.height : frame.width,
      height: turned ? frame.width : frame.height,
      transform: [{ rotate: `${rotation}deg` }],
    } : StyleSheet.absoluteFill} />;
}

function VideoPreview({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (instance) => { instance.muted = true; });
  return <VideoView player={player} nativeControls contentFit="contain" style={StyleSheet.absoluteFill} />;
}

const styles = StyleSheet.create({ videoIcon: { flex: 1, justifyContent: 'center', alignItems: 'center' } });
