import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { EsogramMediaEditor, type MediaStickerResult } from '@/modules/esogram-media-sdk/src/EsogramMediaEditor';
import type { EsogramMediaAsset } from '@/modules/esogram-media-sdk/src/types';
import { exportVideo } from '@/modules/esogram-media-sdk/src/video-export';
import { searchGifs, gifPreview, gifUrl } from '@/lib/giphy';
import { searchAudiusTracks, getAudiusStreamUrl } from '@/lib/audius';
import { useCreateStore } from '@/store/createStore';

type TargetMode = 'post' | 'reel' | 'story';

export default function MediaStudioRoute() {
  const [asset, setAsset] = useState<EsogramMediaAsset | null>(null);
  const [mode, setMode] = useState<TargetMode>('reel');
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState('');
  const setKind = useCreateStore(state => state.setKind);
  const setMedia = useCreateStore(state => state.setMedia);

  const pickMedia = async () => {
    setPicking(true);
    setError('');
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images', 'videos'],
        quality: 1,
        videoMaxDuration: 180,
      });
      if (result.canceled || !result.assets[0]) return;
      const item = result.assets[0];
      const kind = item.type === 'video' ? 'video' : 'photo';
      setAsset({
        uri: item.uri,
        kind,
        width: item.width || 1080,
        height: item.height || (kind === 'video' ? 1920 : 1080),
        durationMs: item.duration ?? undefined,
        mimeType: item.mimeType ?? undefined,
        fileName: item.fileName ?? undefined,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not open your media library.');
    } finally {
      setPicking(false);
    }
  };

  const findStickers = async (query: string): Promise<MediaStickerResult[]> => {
    const results = await searchGifs(query, true, 24);
    return results.map(gif => ({
      id: gif.id,
      title: gif.title,
      previewUri: gifPreview(gif),
      uri: gifUrl(gif),
      isAnimated: Boolean(gif.images.fixed_width.mp4 || gif.images.original.mp4),
      width: Number(gif.images.fixed_width.width) || 240,
      height: Number(gif.images.fixed_width.height) || 240,
    }));
  };

  const findMusic = async (query: string) => {
    const tracks = await searchAudiusTracks(query);
    return tracks.map(track => ({
      id: track.id,
      title: track.name,
      artist: track.artist,
      uri: getAudiusStreamUrl(track.id),
      durationMs: track.duration * 1000,
    }));
  };

  const finishExport = async (source: EsogramMediaAsset, recipe: any, photoUri?: string) => {
    const uri = source.kind === 'photo'
      ? photoUri
      : (await exportVideo(source, recipe)).uri;
    if (!uri) throw new Error('The editor did not return an exported file.');
    setKind(mode);
    setMedia([{
      uri,
      originalUri: source.uri,
      type: source.kind === 'photo' ? 'image' : 'video',
      width: source.width ?? 1080,
      height: source.height ?? 1920,
      duration: source.kind === 'video' ? (recipe.trimEndMs - recipe.trimStartMs) / 1000 : undefined,
      mimeType: source.kind === 'photo' ? 'image/jpeg' : 'video/mp4',
      fileName: source.kind === 'photo' ? 'esogram-edited.jpg' : 'esogram-edited.mp4',
      editedExport: true,
    }]);
    router.replace(mode === 'reel' ? '/create/reel/caption' : mode === 'story' ? '/story/editor' : '/create/caption');
  };

  if (asset) {
    return (
      <EsogramMediaEditor
        asset={asset}
        mode={mode}
        onClose={() => setAsset(null)}
        searchStickers={findStickers}
        onRequestExport={finishExport}
      />
    );
  }

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} accessibilityRole="button" style={styles.iconButton}>
          <Ionicons name="chevron-back" size={26} color="#FFFFFF" />
        </Pressable>
        <View style={styles.heading}>
          <Text style={styles.title}>Esogram Media Studio</Text>
          <Text style={styles.subtitle}>Create before you share</Text>
        </View>
      </View>
      <View style={styles.body}>
        <View style={styles.previewCard}>
          <Ionicons name="images-outline" size={46} color="#A855F7" />
          <Text style={styles.cardTitle}>Start with your media</Text>
          <Text style={styles.cardCopy}>Choose a photo or video to open the full editor with filters, text, stickers, drawing, music and animation tools.</Text>
        </View>
        <Text style={styles.sectionLabel}>EXPORT TO</Text>
        <View style={styles.modeRow}>
          {(['post', 'reel', 'story'] as TargetMode[]).map(item => (
            <Pressable key={item} onPress={() => setMode(item)} style={[styles.mode, mode === item && styles.modeActive]}>
              <Text style={[styles.modeText, mode === item && styles.modeTextActive]}>{item.toUpperCase()}</Text>
            </Pressable>
          ))}
        </View>
        <Pressable style={styles.pickButton} onPress={pickMedia} disabled={picking}>
          {picking ? <ActivityIndicator color="#FFFFFF" /> : <Ionicons name="add" size={23} color="#FFFFFF" />}
          <Text style={styles.pickText}>{picking ? 'Opening library…' : 'Choose photo or video'}</Text>
        </Pressable>
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </View>
      <Text style={styles.footer}>Your original media stays unchanged. Export creates a new file.</Text>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#08070D' },
  header: { minHeight: 64, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, borderBottomWidth: 1, borderBottomColor: '#30283D' },
  iconButton: { width: 42, height: 46, justifyContent: 'center' },
  heading: { flex: 1 },
  title: { color: '#FFFFFF', fontSize: 19, fontWeight: '800' },
  subtitle: { color: '#A49AAF', fontSize: 12, marginTop: 2 },
  body: { flex: 1, justifyContent: 'center', paddingHorizontal: 24, gap: 20 },
  previewCard: { minHeight: 230, borderRadius: 24, borderWidth: 1, borderColor: '#30283D', backgroundColor: '#15121E', alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  cardTitle: { color: '#FFFFFF', fontSize: 20, fontWeight: '800' },
  cardCopy: { color: '#A49AAF', fontSize: 14, lineHeight: 21, textAlign: 'center' },
  sectionLabel: { color: '#A49AAF', fontSize: 11, fontWeight: '800', letterSpacing: 1.4 },
  modeRow: { flexDirection: 'row', gap: 10 },
  mode: { flex: 1, borderRadius: 14, borderWidth: 1, borderColor: '#30283D', paddingVertical: 14, alignItems: 'center', backgroundColor: '#15121E' },
  modeActive: { backgroundColor: '#2A1742', borderColor: '#A855F7' },
  modeText: { color: '#A49AAF', fontWeight: '800', fontSize: 12 },
  modeTextActive: { color: '#FFFFFF' },
  pickButton: { minHeight: 58, borderRadius: 17, backgroundColor: '#8B3DFF', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  pickText: { color: '#FFFFFF', fontWeight: '800', fontSize: 16 },
  error: { color: '#FF7187', fontSize: 13 },
  footer: { color: '#776D83', fontSize: 11, textAlign: 'center', padding: 16 },
});
