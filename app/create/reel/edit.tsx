import { VideoEditor, getVideoInfo } from '@dahab-tech/react-native-media-editor/videoEditor';
import { useRouter } from 'expo-router';
import { Alert, Text, View } from 'react-native';
import { persistEditorExport } from '@/lib/media/persistEditorExport';
import { useCreateStore } from '@/store/createStore';
import { useEffect } from 'react';

const INSTAGRAM_EDITOR_THEME = {
  colors: {
    background: '#000000',
    surface: '#121212',
    text: '#FFFFFF',
    textMuted: '#A8A8A8',
    accent: '#0095F6',
    onAccent: '#FFFFFF',
    danger: '#ED4956',
    border: '#262626',
    overlay: 'rgba(0, 0, 0, 0.55)',
    panelSurface: 'rgba(18, 18, 18, 0.96)',
  },
};

export default function ReelEditorScreen() {
  const router = useRouter();
  const media = useCreateStore((state) => state.media);
  const sourceMedia = media[0];
  const source = sourceMedia?.originalUri ?? sourceMedia?.uri ?? '';

  useEffect(() => {
    if (!sourceMedia || sourceMedia.type !== 'video') {
      router.replace('/create/reel/picker');
    }
  }, [router, sourceMedia]);

  const handleCoverSelected = async (result: { uri: string }) => {
    try {
      const uri = await persistEditorExport(
        result.uri,
        `esogram-reel-cover-${Date.now()}.jpg`,
      );
      useCreateStore.getState().setReelCover(uri);
    } catch (error) {
      // Cover generation is optional; the exported video's first frame remains the fallback.
    }
  };

  const handleExport = async (result: { uri: string; durationMs: number }) => {
    try {
      const current = useCreateStore.getState();
      const original = current.media[0];
      if (!original || original.type !== 'video') {
        throw new Error('The selected Reel video is no longer available.');
      }

      const uri = await persistEditorExport(
        result.uri,
        `esogram-reel-edited-${Date.now()}.mp4`,
      );
      const info = await getVideoInfo(uri);
      const durationMs = result.durationMs > 0 ? result.durationMs : info.durationMs;

      const updatedMedia = current.media.map((item, index) => index === 0 ? {
        ...item,
        originalUri: item.originalUri ?? item.uri,
        uri,
        fileName: 'esogram-reel-edited.mp4',
        mimeType: 'video/mp4',
        fileSize: null,
        width: info.width,
        height: info.height,
        duration: durationMs / 1000,
        editedExport: true,
      } : item);

      // Update only the media file. Caption, music, audience, tags and other
      // draft settings must survive the transition to the caption screen.
      useCreateStore.setState({ media: updatedMedia });
      current.setFilter('Original');
      router.replace('/create/caption?kind=reel');
    } catch (error) {
      Alert.alert(
        'Could not export Reel',
        error instanceof Error ? error.message : 'The edited video could not be saved.',
      );
    }
  };

  if (!source) {
    return (
      <View style={{ flex: 1, backgroundColor: '#000000', alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: '#FFFFFF' }}>Preparing your video…</Text>
      </View>
    );
  }

  return (
    <VideoEditor
      source={source}
      title="Edit reel"
      colorScheme="dark"
      theme={INSTAGRAM_EDITOR_THEME}
      onCancel={() => {
        if (router.canGoBack()) router.back();
        else router.replace('/create/reel/picker');
      }}
      onCoverSelected={(result) => { void handleCoverSelected(result); }}
      onExport={(result) => { void handleExport(result); }}
      onError={(error: Error) => Alert.alert('Reel editor error', error.message)}
    />
  );
}
