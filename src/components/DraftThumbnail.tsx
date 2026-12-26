import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as VideoThumbnails from 'expo-video-thumbnails';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet } from 'react-native';
import { draftMediaUri, type Project } from '@/src/screens/TikTokStyleEditor/editorDraft';
import { readWebFilmstrip } from '@/src/screens/TikTokStyleEditor/webFilmstrip';
import { useTheme } from '@/lib/theme';

export function DraftThumbnail({ item }: { item: Project }) {
  const theme = useTheme();
  const [image, setImage] = useState<string>();
  const first = item.clips[0];
  const uri = item.cover?.uri || first?.uri;
  const video = !item.cover && first?.type === 'video';
  useEffect(() => {
    const controller = new AbortController();
    let local: string | undefined;
    setImage(undefined);
    void (async () => {
      local = await draftMediaUri(uri);
      if (controller.signal.aborted) {
        if (local !== uri && Platform.OS === 'web' && local.startsWith('blob:')) URL.revokeObjectURL(local);
        return;
      }
      const thumbnail = !video ? local : Platform.OS === 'web'
        ? (await readWebFilmstrip(local, [first.start], controller.signal))[0]
        : (await VideoThumbnails.getThumbnailAsync(local, { time: first.start * 1000, quality: 0.55 })).uri;
      if (!controller.signal.aborted) setImage(thumbnail);
    })().catch(() => {});
    return () => {
      controller.abort();
      if (local && local !== uri && Platform.OS === 'web' && local.startsWith('blob:')) URL.revokeObjectURL(local);
    };
  }, [uri, video, first?.start]);
  return image ? <Image source={{ uri: image }} style={StyleSheet.absoluteFill} contentFit="cover" />
    : <Ionicons name={video ? 'videocam-outline' : 'image-outline'} color={theme.textMuted} size={24} />;
}
