/**
 * Reel Help page (placeholder route for the queued ReelHelp design).
 * Opened from the ? button on ReelUpload.
 */
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fonts2026 } from '../theme/fonts2026';

export default function ReelHelp() {
  const insets = useSafeAreaInsets();
  const onBack = () => (router.canGoBack() ? router.back() : router.replace('/reel/upload' as never));
  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.topBar}>
        <Pressable style={styles.backBtn} onPress={onBack} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={30} color="#000000" />
        </Pressable>
        <Text style={styles.title}>How reels work</Text>
        <View style={styles.backBtn} />
      </View>
      <View style={styles.body}>
        <Text style={styles.text}>Reels are short vertical videos. Record or upload a clip, add audio, effects, a timer or speed, then edit and share it.</Text>
        <Text style={styles.text}>Reels stay on your Profile under the Reels tab. They do not expire after 24 hours.</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FFFFFF' },
  topBar: { height: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 },
  backBtn: { width: 44, height: 48, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', color: '#000000', fontSize: 21, fontFamily: fonts2026.sansBold },
  body: { paddingHorizontal: 20, paddingTop: 16, gap: 14 },
  text: { color: '#000000', fontSize: 16, lineHeight: 23, fontFamily: fonts2026.sans },
});
