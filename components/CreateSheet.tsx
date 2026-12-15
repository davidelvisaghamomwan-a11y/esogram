/**
 * CreateSheet — the big + in the tab bar.
 *
 * Create is an action, not a place: the button never navigates to an empty
 * "create tab". It opens this sheet over the current tab, and each row goes to
 * the first step of that flow:
 *
 *   Post   /create/post
 *   Reel   /create/reel
 *   Story  /create/story
 *   Live   /live/go
 *
 * The sheet reads `tabStore.createSheetOpen`, so the tab bar can open it and the
 * deep link `esogram://create` can open it too.
 */
import { Ionicons } from '@expo/vector-icons';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTabStore } from '@/store/tabStore';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { guardRestrictedAction } from '@/lib/restrictedActions';
import { go } from '@/utils/navigation';

type Option = {
  key: string;
  title: string;
  subtitle: string;
  icon: keyof typeof Ionicons.glyphMap;
  path: string;
  /** A restricted action needs the guard; AI Studio is open to everyone. */
  action?: 'post' | 'live';
};

const OPTIONS: Option[] = [
  {
    key: 'reel',
    title: 'Reel',
    subtitle: 'Pick clips, trim on import and edit in Edits',
    icon: 'videocam-outline',
    path: '/create-flow/gallery?mode=reel',
  },
  {
    key: 'post',
    title: 'Post',
    subtitle: 'A photo or a video on your grid',
    icon: 'image-outline',
    path: '/create-flow/gallery?mode=post',
  },
  {
    key: 'story',
    title: 'Story',
    subtitle: 'A photo or a video for 24 hours',
    icon: 'aperture-outline',
    path: '/create-flow/camera?mode=story',
  },
  {
    key: 'live',
    title: 'Live',
    subtitle: 'Broadcast to your followers',
    icon: 'radio-outline',
    path: '/live/go',
    action: 'live',
  },
  {
    key: 'edits-pro',
    title: 'Edits Pro',
    subtitle: 'Edits v457.0: First Draft, LUT, captions, layered timeline',
    icon: 'cut-outline',
    path: '/create-flow/gallery?mode=edits-pro',
  },
];

export function CreateSheet() {
  const theme = useTheme();
  const { safeBottom, contentMax } = useLayout();
  const open = useTabStore((state) => state.createSheetOpen);
  const close = useTabStore((state) => state.closeCreateSheet);

  const pick = (path: string, action?: 'post' | 'live') => {
    if (action && !guardRestrictedAction(action)) {
      close();
      return;
    }
    close();
    go(path);
  };

  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={close}>
      <Pressable
        style={[styles.backdrop, { backgroundColor: theme.scrim }]}
        onPress={close}
        accessibilityLabel="Close create menu">
        <Pressable
          style={[
            styles.sheet,
            {
              backgroundColor: theme.background,
              borderColor: theme.border,
              paddingBottom: 14 + safeBottom,
              maxWidth: contentMax,
            },
          ]}
          onPress={() => {}}>
          <View style={[styles.handle, { backgroundColor: theme.border }]} />
          <Text style={[styles.title, { color: theme.text }]}>Create</Text>
          <Text style={[styles.subtitle, { color: theme.textMuted }]}>
            Choose what you want to share.
          </Text>

          {OPTIONS.map((option) => (
            <Pressable
              key={option.key}
              onPress={() => pick(option.path, option.action ?? (option.key === 'post' ? 'post' : undefined))}
              accessibilityRole="button"
              accessibilityLabel={option.title}
              style={({ pressed }) => [
                styles.row,
                {
                  borderBottomColor: theme.border,
                  backgroundColor: pressed ? theme.surface : 'transparent',
                },
              ]}>
              <View style={[styles.iconBox, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <Ionicons name={option.icon} size={22} color={theme.text} />
              </View>
              <View style={styles.rowBody}>
                <Text style={[styles.rowTitle, { color: theme.text }]}>{option.title}</Text>
                <Text style={[styles.rowSubtitle, { color: theme.textMuted }]} numberOfLines={1}>
                  {option.subtitle}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
            </Pressable>
          ))}

          <Pressable
            onPress={close}
            accessibilityRole="button"
            accessibilityLabel="Cancel"
            style={styles.cancel}>
            <Text style={[styles.cancelText, { color: theme.textMuted }]}>Cancel</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    width: '100%',
    alignSelf: 'center',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, marginBottom: 10 },
  title: { fontSize: 20, fontWeight: '800' },
  subtitle: { fontSize: 13, marginTop: 2, marginBottom: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 58,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBody: { flex: 1, minWidth: 0 },
  rowTitle: { fontSize: 16, fontWeight: '600' },
  rowSubtitle: { fontSize: 13, marginTop: 1 },
  cancel: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  cancelText: { fontSize: 14, fontWeight: '600' },
});
