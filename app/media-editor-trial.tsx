import { VideoEditor } from '@dahab-tech/react-native-media-editor/videoEditor';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Alert, Pressable, SafeAreaView, StatusBar, StyleSheet, Text, View } from 'react-native';

export default function DahabMediaEditorTrialScreen() {
  const [videoUri, setVideoUri] = useState<string | null>(null);
  const [exportedUri, setExportedUri] = useState<string | null>(null);

  const pickVideo = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Permission needed', 'Allow Esogram to access your videos to test the editor.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['videos'],
      allowsMultipleSelection: false,
      quality: 1,
    });
    if (result.canceled || !result.assets[0]) return;
    setExportedUri(null);
    setVideoUri(result.assets[0].uri);
  };

  if (videoUri) {
    return (
      <View style={styles.editor}>
        <StatusBar hidden />
        <VideoEditor
          source={videoUri}
          onCancel={() => setVideoUri(null)}
          onExport={(result) => {
            setExportedUri(result.uri);
            setVideoUri(null);
            Alert.alert('Export complete', 'The edited video was exported to the app cache. It is not published to Esogram.', [
              { text: 'Choose another video', onPress: () => void pickVideo() },
              { text: 'Done', style: 'default' },
            ]);
          }}
          onError={(error) => Alert.alert('Editor error', error.message)}
          theme={{ colors: { accent: '#FF2856', background: '#08080D' } }}
        />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.page}>
      <StatusBar barStyle="light-content" backgroundColor="#08080D" />
      <View style={styles.content}>
        <Text style={styles.eyebrow}>ESOGRAM LAB</Text>
        <Text style={styles.title}>Dahab Media Editor</Text>
        <Text style={styles.description}>
          Isolated SDK trial. Your existing TikTok-style Esogram editor and publishing flow are unchanged.
        </Text>
        <Pressable style={styles.button} onPress={() => void pickVideo()}>
          <Text style={styles.buttonText}>Choose a video to test</Text>
        </Pressable>
        {exportedUri ? <Text style={styles.note}>Last export: {exportedUri}</Text> : null}
        <Text style={styles.note}>Exports stay in the app cache. This trial does not publish or upload media.</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#08080D' },
  content: { flex: 1, justifyContent: 'center', padding: 28 },
  eyebrow: { color: '#FF2856', fontSize: 12, fontWeight: '800', letterSpacing: 2, marginBottom: 12 },
  title: { color: '#FFFFFF', fontSize: 30, fontWeight: '800', marginBottom: 12 },
  description: { color: '#A7A7B2', fontSize: 15, lineHeight: 23, marginBottom: 28 },
  button: { minHeight: 54, borderRadius: 16, backgroundColor: '#FF2856', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  buttonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  note: { color: '#777783', fontSize: 12, lineHeight: 18, marginTop: 18 },
  editor: { flex: 1, backgroundColor: '#08080D' },
});
