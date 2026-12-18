import React, { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, SafeAreaView, StyleSheet, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { EsogramMediaEditor, type EsogramMediaAsset, type EsogramMediaMode } from '@esogram/media-sdk';

export default function MediaStudioRoute() {
  const [asset, setAsset] = useState<EsogramMediaAsset | null>(null);
  const [mode, setMode] = useState<EsogramMediaMode>('reel');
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
        onRequestExport={(_asset, recipe, exportedUri) => {
          if (exportedUri) {
            Alert.alert('Photo exported', `Your cropped and rotated photo is ready on this device.\n\n${exportedUri}`, [{ text: 'OK' }]);
          } else if (recipe.kind === 'video') {
            Alert.alert('Video export not ready', 'The video rendering pipeline is the next SDK milestone. Your original video has not been changed.');
          }
        }}
      />
    );
  }

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.header}>
        <Text style={styles.brand}>esogram</Text>
        <Text style={styles.subtitle}>MEDIA STUDIO · PREVIEW</Text>
      </View>
      <Text style={styles.title}>Create something worth sharing.</Text>
      <Text style={styles.description}>Choose a photo or video to open the first Esogram Media SDK editor prototype.</Text>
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
      <Text style={styles.note}>Prototype only: editing recipes and preview are available. Final rendered export is being built separately.</Text>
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
