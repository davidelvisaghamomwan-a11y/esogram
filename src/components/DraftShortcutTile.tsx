import { StyleSheet, Text } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useTheme } from '@/lib/theme';
import type { Project } from '@/src/screens/TikTokStyleEditor/editorDraft';
import { DraftThumbnail } from './DraftThumbnail';

export function DraftShortcutTile({ latest, count, size, onPress }: {
  latest: Project; count: number; size: number; onPress: () => void;
}) {
  const theme = useTheme();
  const label = count > 1 ? `Draft • ${count}` : 'Draft';
  return <Pressable style={[styles.tile, { width: size, height: size, backgroundColor: theme.skeleton }]}
    accessibilityRole="button" accessibilityLabel={`Open drafts, ${count} ${count === 1 ? 'draft' : 'drafts'}`} onPress={onPress}>
    <DraftThumbnail item={latest} />
    <Text style={[styles.badge, { color: theme.overlayText, backgroundColor: theme.mediaBackground }]}>{label}</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  tile: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', left: 5, bottom: 5, paddingHorizontal: 6, paddingVertical: 3, borderRadius: 4, fontWeight: '700', fontSize: 12 },
});
