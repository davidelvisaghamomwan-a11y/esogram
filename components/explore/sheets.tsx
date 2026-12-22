/**
 * The two bottom sheets of Explore.
 *
 * `TileActionsSheet` opens on a long press: Save, Not interested, Copy link,
 * open the post or reel, open the profile and Report. `PreferencesSheet` opens
 * on a long press of the Explore background: reset personalisation and the two
 * content switches.
 */
import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { Modal, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ExploreTile } from '@/lib/exploreData';
import { useExplorePalette } from '@/lib/exploreTheme';
import { useExploreStore } from '@/store/exploreStore';

type IoniconName = ComponentProps<typeof Ionicons>['name'];

function SheetFrame({ visible, onClose, children }: { visible: boolean; onClose: () => void; children: React.ReactNode }) {
  const palette = useExplorePalette();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: palette.background,
              borderColor: palette.border,
              paddingBottom: Math.max(insets.bottom, 12),
            },
          ]}>
          <View style={[styles.handle, { backgroundColor: palette.border }]} />
          <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function SheetRow({
  icon,
  label,
  value,
  onPress,
  destructive = false,
}: {
  icon: IoniconName;
  label: string;
  value?: string;
  onPress: () => void;
  destructive?: boolean;
}) {
  const palette = useExplorePalette();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.row, { borderTopColor: palette.border }, pressed ? styles.rowPressed : null]}>
      <Ionicons name={icon} size={22} color={destructive ? '#ED4956' : palette.text} />
      <Text style={[styles.rowLabel, { color: destructive ? '#ED4956' : palette.text }]} numberOfLines={1}>
        {label}
      </Text>
      {value ? (
        <Text style={[styles.rowValue, { color: palette.secondary }]} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
    </Pressable>
  );
}

export function TileActionsSheet({
  tile,
  saved,
  onClose,
  onSave,
  onNotInterested,
  onInterested,
  onCopyLink,
  onOpen,
  onReport,
  onProfile,
}: {
  tile: ExploreTile | null;
  saved: boolean;
  onClose: () => void;
  onSave: () => void;
  onNotInterested: () => void;
  onInterested?: () => void;
  onCopyLink: () => void;
  onOpen: () => void;
  onReport: () => void;
  onProfile: () => void;
}) {
  const palette = useExplorePalette();
  if (!tile) return null;
  return (
    <SheetFrame visible onClose={onClose}>
      <View style={styles.titleWrap}>
        <Text style={[styles.title, { color: palette.text }]} numberOfLines={1}>
          @{tile.username}
        </Text>
        <Text style={[styles.subtitle, { color: palette.secondary }]} numberOfLines={1}>
          {tile.caption || 'Explore'}
        </Text>
      </View>
      <SheetRow icon={saved ? 'bookmark' : 'bookmark-outline'} label={saved ? 'Saved' : 'Save'} onPress={onSave} />
      {onInterested ? <SheetRow icon="heart-outline" label="Interested" onPress={onInterested} /> : null}
      <SheetRow icon="eye-off-outline" label="Not interested" onPress={onNotInterested} />
      <SheetRow icon="link-outline" label="Copy link" onPress={onCopyLink} />
      <SheetRow
        icon="open-outline"
        label={tile.kind === 'reel' ? 'Go to reel' : 'Go to post'}
        onPress={onOpen}
      />
      <SheetRow icon="person-outline" label="View profile" onPress={onProfile} />
      <SheetRow icon="flag-outline" label="Report" onPress={onReport} destructive />
    </SheetFrame>
  );
}

export function PreferencesSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const palette = useExplorePalette();
  const hideSensitive = useExploreStore((state) => state.hideSensitive);
  const snoozeSuggested = useExploreStore((state) => state.snoozeSuggested);
  const setHideSensitive = useExploreStore((state) => state.setHideSensitive);
  const setSnoozeSuggested = useExploreStore((state) => state.setSnoozeSuggested);
  const resetExplore = useExploreStore((state) => state.resetExplore);
  const likedCategories = useExploreStore((state) => state.likedCategories);
  const clearHistory = useExploreStore((state) => state.clearHistory);

  return (
    <SheetFrame visible={visible} onClose={onClose}>
      <View style={styles.titleWrap}>
        <Text style={[styles.title, { color: palette.text }]}>Explore preferences</Text>
        <Text style={[styles.subtitle, { color: palette.secondary }]}>
          {likedCategories.length
            ? `Based on your likes in ${likedCategories.join(', ')}`
            : 'Based on your likes and follows'}
        </Text>
      </View>

      <View style={[styles.toggleRow, { borderTopColor: palette.border }]}>
        <View style={styles.toggleText}>
          <Text style={[styles.rowLabel, { color: palette.text }]}>Hide sensitive content</Text>
          <Text style={[styles.toggleHint, { color: palette.secondary }]}>
            Keep posts that some people may find upsetting out of the wall.
          </Text>
        </View>
        <Switch
          value={hideSensitive}
          onValueChange={setHideSensitive}
          trackColor={{ true: '#0095F6', false: palette.border }}
          accessibilityLabel="Hide sensitive content"
        />
      </View>

      <View style={[styles.toggleRow, { borderTopColor: palette.border }]}>
        <View style={styles.toggleText}>
          <Text style={[styles.rowLabel, { color: palette.text }]}>Snooze suggested posts</Text>
          <Text style={[styles.toggleHint, { color: palette.secondary }]}>
            Hide the “Suggested for you” card between the tiles for now.
          </Text>
        </View>
        <Switch
          value={snoozeSuggested}
          onValueChange={setSnoozeSuggested}
          trackColor={{ true: '#0095F6', false: palette.border }}
          accessibilityLabel="Snooze suggested posts"
        />
      </View>

      <SheetRow icon="refresh-outline" label="Reset Explore" value="Clears personalisation" onPress={resetExplore} />
      <SheetRow icon="trash-outline" label="Clear search history" onPress={clearHistory} destructive />
      <Pressable style={styles.done} onPress={onClose} accessibilityRole="button" accessibilityLabel="Done">
        <Text style={[styles.doneText, { color: palette.text }]}>Done</Text>
      </Pressable>
    </SheetFrame>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: {
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    maxHeight: '82%',
  },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, marginTop: 8, marginBottom: 4 },
  titleWrap: { paddingHorizontal: 18, paddingVertical: 12, alignItems: 'center' },
  title: { fontSize: 15, fontWeight: '700' },
  subtitle: { fontSize: 12, marginTop: 3, textAlign: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 54,
    paddingHorizontal: 18,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  rowPressed: { opacity: 0.55 },
  rowLabel: { flex: 1, fontSize: 15 },
  rowValue: { fontSize: 12, maxWidth: 150 },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  toggleText: { flex: 1 },
  toggleHint: { fontSize: 12, marginTop: 3, lineHeight: 16 },
  done: { minHeight: 50, alignItems: 'center', justifyContent: 'center' },
  doneText: { fontSize: 15, fontWeight: '700' },
});
