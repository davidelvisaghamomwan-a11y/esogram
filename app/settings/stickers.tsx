/**
 * Sticker, GIF and emoji settings.
 *
 * Route: /settings/stickers
 * Deep links: instaclone://settings/stickers, https://instaclone.app/settings/stickers
 */
import { Ionicons } from '@expo/vector-icons';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useStickerStore } from '@/store/stickerStore';
import { ListRow, Notice, useNotice } from '@/components/profile/ui';
import { go, goBack } from '@/utils/navigation';

export default function StickerSettingsRoute() {
  const theme = useTheme();
  const { safeBottom } = useLayout();
  const settings = useStickerStore((state) => state.settings);
  const setSetting = useStickerStore((state) => state.setSetting);
  const clearRecent = useStickerStore((state) => state.clearRecent);
  const { notice, show } = useNotice();

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable onPress={() => goBack('/settings/messages')} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Stickers and GIFs</Text>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: safeBottom + 30 }}>
        <ListRow
          title="Show stickers in picker"
          right={
            <Switch
              value={settings.showStickers}
              onValueChange={(value) => setSetting('showStickers', value)}
              trackColor={{ true: theme.accent, false: theme.border }}
            />
          }
        />
        <ListRow
          title="Show GIFs"
          right={
            <Switch
              value={settings.showGifs}
              onValueChange={(value) => setSetting('showGifs', value)}
              trackColor={{ true: theme.accent, false: theme.border }}
            />
          }
        />
        <ListRow
          title="Show avatars"
          right={
            <Switch
              value={settings.showAvatars}
              onValueChange={(value) => setSetting('showAvatars', value)}
              trackColor={{ true: theme.accent, false: theme.border }}
            />
          }
        />
        <ListRow
          title="Auto-play GIFs"
          subtitle="Play a GIF as soon as it is in view."
          right={
            <Switch
              value={settings.autoplayGifs}
              onValueChange={(value) => setSetting('autoplayGifs', value)}
              trackColor={{ true: theme.accent, false: theme.border }}
            />
          }
        />
        <ListRow
          title="Save recent"
          subtitle="Keep the last 10 stickers, GIFs and emojis you used."
          right={
            <Switch
              value={settings.saveRecent}
              onValueChange={(value) => setSetting('saveRecent', value)}
              trackColor={{ true: theme.accent, false: theme.border }}
            />
          }
        />

        <Text style={[styles.section, { color: theme.textMuted }]}>Recent</Text>
        <ListRow
          title="Clear recent stickers"
          icon="trash-outline"
          destructive
          onPress={() => {
            clearRecent('sticker');
            show('Recent stickers cleared');
          }}
        />
        <ListRow
          title="Clear recent GIFs"
          icon="trash-outline"
          destructive
          onPress={() => {
            clearRecent('gif');
            show('Recent GIFs cleared');
          }}
        />
        <ListRow
          title="Clear recent emojis"
          icon="trash-outline"
          destructive
          onPress={() => {
            clearRecent('emoji');
            show('Recent emojis cleared');
          }}
        />
        <ListRow
          title="Manage packs"
          subtitle="Add or remove sticker packs."
          icon="albums-outline"
          onPress={() => go('/direct/stickers/packs')}
        />
      </ScrollView>

      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 16, fontWeight: '700' },
  section: { fontSize: 12, fontWeight: '600', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8, textTransform: 'uppercase', letterSpacing: 0.4 },
});
