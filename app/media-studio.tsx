import React, { useState } from 'react';
import { router } from 'expo-router';
import { ActivityIndicator, Alert, Pressable, SafeAreaView, StyleSheet, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { EsogramMediaEditor, exportVideo, type EsogramMediaAsset, type EsogramMediaMode } from '@esogram/media-sdk';
import { useCreateStore } from '@/store/createStore';
import { gifPreview, gifUrl, searchGifs } from '@/lib/giphy';
import { getAudiusStreamUrl, searchAudiusTracks } from '@/lib/audius';

export default function MediaStudioRoute() {
  const [asset, setAsset] = useState<EsogramMediaAsset | null>(null);
  const [mode, setMode] = useState<EsogramMediaMode>('post');
  const [busy, setBusy] = useState(false);

  const pickMedia = async () => {
    setBusy(true);
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) return;
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images', 'videos'],
        allowsEditing: false,
        quality: 1,
        videoMaxDuration: 180,
      });
      if (result.canceled || !result.assets[0]) return;
      const selected = result.assets[0];
      setAsset({
        uri: selected.uri,
        kind: selected.type === 'video' ? 'video' : 'photo',
        width: selected.width,
        height: selected.height,
        durationMs: selected.duration ?? undefined,
        mimeType: selected.mimeType ?? undefined,
        fileName: selected.fileName ?? undefined,
      });
    } finally {
      setBusy(false);
    }
  };

  if (asset) {
    return (
      <EsogramMediaEditor
        asset={asset}
        mode={mode}
        onClose={() => setAsset(null)}
        onRecipeChange={() => {}}
        searchStickers={async (query) => {
          const results = await searchGifs(query, true, 24);
          return results.map((gif) => ({
            id: gif.id, title: gif.title, previewUri: gifPreview(gif),
            uri: gifUrl(gif) || gifPreview(gif), isAnimated: true,
          }));
        }}
        searchMusic={async (query) => {
          const tracks = await searchAudiusTracks(query);
          return tracks.map((track) => ({
            id: track.id,
            title: track.name,
            artist: track.artist,
            uri: getAudiusStreamUrl(track.id),
            durationMs: Math.max(0, track.duration * 1000),
          }));
        }}
        onRequestExport={async (sourceAsset, recipe, exportedUri) => {
          if (sourceAsset.kind === 'video') {
            const output = await exportVideo(sourceAsset, recipe);
            if (!output.uri.startsWith('file://') || !Number.isFinite(output.durationMs) || output.durationMs <= 0) {
              throw new Error('The video export is incomplete. Please export again.');
            }
            if (mode === 'story' && output.durationMs > 60_000) {
              throw new Error('Stories can be up to 60 seconds. Trim the video before exporting.');
            }
            const store = useCreateStore.getState();
            const editedVideo = {
              uri: output.uri, originalUri: sourceAsset.uri, type: 'video' as const,
              fileName: 'esogram-edited-video.mp4', mimeType: 'video/mp4', fileSize: null,
              width: sourceAsset.width ?? 0, height: sourceAsset.height ?? 0,
              duration: output.durationMs / 1000, editedExport: true,
            };

            // The native renderer already mixes the selected soundtrack into the MP4.
            // Do not add the same track again in the publishing flow.
            if (mode === 'story') {
              router.replace({
                pathname: '/story/editor',
                params: { uri: output.uri, kind: 'video', duration: String(output.durationMs) },
              });
              return;
            }

            store.setKind(mode === 'reel' ? 'reel' : 'post');
            store.setMedia([editedVideo]);
            store.setVideoVolume(1);
            store.setMusicVolume(1);
            store.setMusic(null);

            if (mode === 'reel') router.replace('/create/reel/caption' as never);
            else router.replace('/create/caption' as never);
            return;
          }
          if (!exportedUri || !exportedUri.startsWith('file://')) {
            throw new Error('The photo renderer did not return a local exported JPEG.');
          }
          if (mode === 'story') {
            router.replace({ pathname: '/story/editor', params: { uri: exportedUri, kind: 'photo' } });
            return;
          }
          if (mode !== 'post') {
            Alert.alert('Choose a video for Reels', 'Reels require a video. Choose Post or Story for this photo.');
            return;
          }
          useCreateStore.getState().setKind('post');
          useCreateStore.getState().setMedia([{
            uri: exportedUri, originalUri: sourceAsset.uri, type: 'image',
            fileName: 'esogram-edited-photo.jpg', mimeType: 'image/jpeg', fileSize: null,
            width: sourceAsset.width ?? 0, height: sourceAsset.height ?? 0, editedExport: true,
          }]);
          router.replace('/create/caption' as never);
        }}
      />
    );
  }

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.header}>
        <Text style={styles.brand}>esogram</Text>
        <Text style={styles.subtitle}>ESOGRAM MEDIA STUDIO</Text>
      </View>
      <Text style={styles.title}>Create something worth sharing.</Text>
      <Text style={styles.description}>Edit photos and videos, then continue directly to Esogram Posts, Reels or Stories.</Text>
      <View style={styles.modeRow}>
        {(['post', 'story', 'reel'] as const).map(item => (
          <Pressable key={item} onPress={() => setMode(item)} style={[styles.mode, mode === item && styles.modeActive]}>
            <Text style={[styles.modeText, mode === item && styles.modeTextActive]}>{item.toUpperCase()}</Text>
          </Pressable>
        ))}
      </View>
      <Pressable onPress={pickMedia} disabled={busy} style={styles.pickButton}>
        {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.pickText}>Choose photo or video</Text>}
      </Pressable>
      <Text style={styles.note}>Edited photos continue to Posts or Stories. Edited videos continue to Posts, Reels or Stories with the soundtrack already mixed into the exported MP4.</Text>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#08070D', paddingHorizontal: 24, justifyContent: 'center' },
  header: { alignItems: 'center', marginBottom: 56 },
  brand: { color: '#FFFFFF', fontSize: 28, fontWeight: '900' },
  subtitle: { color: '#A49AAF', fontSize: 9, letterSpacing: 3, marginTop: 4 },
  title: { color: '#FFFFFF', fontSize: 30, lineHeight: 36, fontWeight: '800', textAlign: 'center' },
  description: { color: '#A49AAF', fontSize: 14, lineHeight: 21, textAlign: 'center', marginTop: 12, marginBottom: 28 },
  modeRow: { flexDirection: 'row', justifyContent: 'center', gap: 10, marginBottom: 18 },
  mode: { borderWidth: 1, borderColor: '#30283D', borderRadius: 18, paddingHorizontal: 17, paddingVertical: 10 },
  modeActive: { backgroundColor: '#8B3DFF', borderColor: '#8B3DFF' },
  modeText: { color: '#A49AAF', fontSize: 11, fontWeight: '700' },
  modeTextActive: { color: '#FFFFFF' },
  pickButton: { backgroundColor: '#8B3DFF', borderRadius: 16, minHeight: 54, alignItems: 'center', justifyContent: 'center' },
  pickText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  note: { color: '#81778D', fontSize: 11, lineHeight: 17, textAlign: 'center', marginTop: 18 },
});
