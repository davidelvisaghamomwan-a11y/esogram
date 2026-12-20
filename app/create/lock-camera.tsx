/**
 * Lock screen camera media — /create/lock-camera
 *
 * Photos taken with the phone's lock screen camera widget, kept apart from the
 * main gallery. The system widget is not reachable from inside the app, so the
 * list comes from `lockCameraRepo` and each photo can be imported into the
 * create flow.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader } from '@/components/ui/AppHeader';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { SPACE } from '@/lib/design';
import { lockCameraRepo } from '@/lib/spec/repository';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';
import { go } from '@/utils/navigation';

type LockPhoto = { id: string; image: string; label: string };

export default function LockScreenCameraScreen() {
  const theme = useTheme();
  const [photos, setPhotos] = useState<LockPhoto[] | null>(null);
  const [selected, setSelected] = useState<LockPhoto | null>(null);

  useEffect(() => {
    lockCameraRepo.photos().then(setPhotos);
  }, []);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['bottom']}>
      <AppHeader title="Lock screen camera" subtitle="Photos and videos from the widget" />
      {photos === null ? (
        <View style={styles.center}>
          <ActivityIndicator color={theme.accent} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={[type.caption, { color: theme.textMuted }]}>
            These photos are separate from your device gallery. Tap one to import it.
          </Text>
          <View style={styles.grid}>
            {photos.map((photo) => (
              <Pressable
                key={photo.id}
                onPress={() => setSelected(photo)}
                accessibilityRole="button"
                accessibilityLabel={`Photo, ${photo.label}`}
                style={styles.cell}>
                <Image source={{ uri: photo.image }} style={styles.image} />
                <Text style={[type.caption, styles.label, { color: '#FFFFFF' }]} numberOfLines={1}>
                  {photo.label}
                </Text>
              </Pressable>
            ))}
          </View>
          {photos.length === 0 ? (
            <View style={styles.center}>
              <Ionicons name="images-outline" size={34} color={theme.textMuted} />
              <Text style={[type.body, { color: theme.textMuted }]}>
                No photos from the lock screen camera yet.
              </Text>
            </View>
          ) : null}
        </ScrollView>
      )}

      <Sheet
        visible={Boolean(selected)}
        onClose={() => setSelected(null)}
        title="Import this photo?"
        description={selected?.label}>
        <Button
          label="Use in a post"
          onPress={() => {
            const photo = selected;
            setSelected(null);
            go(`/create/edit?source=lock&mediaId=${photo?.id ?? ''}`);
          }}
          fullWidth
        />
        <Button
          label="Use in a story"
          variant="secondary"
          onPress={() => {
            const photo = selected;
            setSelected(null);
            go(`/create/story?source=lock&mediaId=${photo?.id ?? ''}`);
          }}
          fullWidth
        />
        <Button label="Cancel" variant="ghost" onPress={() => setSelected(null)} fullWidth />
      </Sheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: SPACE.sm, padding: SPACE.xxl },
  content: { padding: SPACE.lg, gap: SPACE.md },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 2 },
  cell: { width: '32.6%', aspectRatio: 3 / 4, borderRadius: 4, overflow: 'hidden', justifyContent: 'flex-end' },
  image: { ...StyleSheet.absoluteFillObject },
  label: {
    paddingHorizontal: SPACE.xs,
    paddingVertical: SPACE.xxs,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
});
