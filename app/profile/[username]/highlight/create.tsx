/**
 * New highlight — /profile/:username/highlight/create
 *
 * Opens from the [+] circle at the start of the highlights row.
 * Pick a cover, name it, and it appears on the profile at once.
 */
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useProfileStore } from '@/store/profileStore';
import { Notice, PrimaryButton, ScreenHeader, useNotice } from '@/components/profile/ui';
import { goBack } from '@/utils/navigation';

export default function CreateHighlightScreen() {
  const { username: raw } = useLocalSearchParams<{ username?: string }>();
  const theme = useTheme();
  const { gutter } = useLayout();
  const me = useProfileStore((state) => state.me);
  const addHighlight = useProfileStore((state) => state.addHighlight);
  const archiveStories = useProfileStore((state) => state.archiveStories);
  const [selected, setSelected] = useState<string[]>([]);
  const { notice, show } = useNotice();

  const username = typeof raw === 'string' && raw ? raw : me;
  const [title, setTitle] = useState('');
  const [cover, setCover] = useState<string | null>(null);

  const pick = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      show('Photo access is needed.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [9, 16],
      quality: 0.85,
    });
    if (result.canceled || !result.assets[0]) return;
    setCover(result.assets[0].uri);
  };

  const create = () => {
    if (!cover) {
      show('Pick a cover photo first.');
      return;
    }
    addHighlight(title, cover, selected.length ? selected : [cover]);
    show('Highlight added');
    setTimeout(() => goBack(`/profile/${username}`), 400);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <ScreenHeader title="New highlight" />
      <ScrollView contentContainerStyle={{ padding: gutter, paddingBottom: 40 }}>
        <Pressable
          onPress={() => void pick()}
          style={[styles.coverPicker, { borderColor: theme.border }]}
          accessibilityRole="button"
          accessibilityLabel="Choose a cover photo">
          {cover ? (
            <Image source={{ uri: cover }} style={styles.cover} />
          ) : (
            <>
              <Text style={[styles.pickerIcon, { color: theme.text }]}>＋</Text>
              <Text style={[styles.pickerText, { color: theme.textMuted }]}>Choose a cover</Text>
            </>
          )}
        </Pressable>

        <Text style={[styles.label, { color: theme.textMuted }]}>Stories from your archive</Text>
        <Text style={[styles.helper, { color: theme.textMuted }]}>
          Tap stories to include them. {selected.length ? `${selected.length} selected` : 'Optional'}
        </Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.archiveRow}>
          {archiveStories.slice(0, 20).map((story) => {
            const active = selected.includes(story.image);
            return (
              <Pressable
                key={story.id}
                onPress={() => {
                  setSelected((rows) =>
                    active ? rows.filter((row) => row !== story.image) : [...rows, story.image]
                  );
                  if (!cover) setCover(story.image);
                }}
                style={[styles.archiveItem, { borderColor: active ? theme.accent : theme.border }]}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel="Select archived story">
                <Image source={{ uri: story.image }} style={styles.archiveImage} />
                {active ? (
                  <View style={[styles.check, { backgroundColor: theme.accent }]}>
                    <Ionicons name="checkmark" size={13} color="#FFFFFF" />
                  </View>
                ) : null}
              </Pressable>
            );
          })}
          {archiveStories.length === 0 ? (
            <Text style={[styles.helper, { color: theme.textMuted }]}>No archived stories yet.</Text>
          ) : null}
        </ScrollView>

        <Text style={[styles.label, { color: theme.textMuted }]}>Highlight name</Text>
        <TextInput
          value={title}
          onChangeText={setTitle}
          placeholder="Travel"
          placeholderTextColor={theme.textMuted}
          maxLength={24}
          style={[styles.input, { color: theme.text, borderColor: theme.border }]}
        />

        <View style={styles.actions}>
          <PrimaryButton label="Add to profile" onPress={create} disabled={!cover} />
          <View style={{ height: 8 }} />
          <PrimaryButton label="Cancel" variant="secondary" onPress={() => goBack(`/profile/${username}`)} />
        </View>
      </ScrollView>
      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  coverPicker: {
    alignSelf: 'center',
    width: 148,
    height: 210,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    marginTop: 16,
  },
  cover: { width: '100%', height: '100%' },
  pickerIcon: { fontSize: 30 },
  pickerText: { fontSize: 13, marginTop: 8 },
  label: { fontSize: 12, fontWeight: '700', marginTop: 24, marginBottom: 6 },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    minHeight: 48,
    paddingHorizontal: 12,
    fontSize: 15,
  },
  actions: { marginTop: 24 },
  helper: { fontSize: 12, marginBottom: 8 },
  archiveRow: { gap: 8, paddingVertical: 4 },
  archiveItem: { width: 72, height: 100, borderRadius: 8, borderWidth: 1.5, overflow: 'hidden' },
  archiveImage: { width: '100%', height: '100%' },
  check: { position: 'absolute', right: 4, top: 4, width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
});
