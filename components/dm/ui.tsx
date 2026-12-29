/**
 * Shared DM chrome.
 *
 * Small pieces that every direct message screen uses: the avatar with a
 * presence dot, a group avatar stack, the search pill, an empty state and a
 * choice sheet. Colours come from `useTheme()`; no screen keeps its own hex.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image, Modal, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/Avatar';
import { useLayout } from '@/lib/layout';
import { useTheme } from '@/lib/theme';
import type { DmThread } from '@/lib/dmData';
import { useProfileStore } from '@/store/profileStore';

/** 12 px green dot with a 2 px ring in the screen colour. */
export function PresenceDot({ online, size = 12 }: { online: boolean; size?: number }) {
  const theme = useTheme();
  if (!online) return null;
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: theme.dmOnline,
        borderWidth: 2,
        borderColor: theme.background,
      }}
    />
  );
}

/** One person, with an optional presence dot in the bottom-right corner. */
export function PersonAvatar({
  username,
  size = 56,
  online = false,
  ring,
  avatar,
}: {
  username: string;
  size?: number;
  online?: boolean;
  ring?: string;
  avatar?: string;
}) {
  const users = useProfileStore((state) => state.users);
  const account = users[username];
  return (
    <View style={{ width: size, height: size }}>
      <View
        style={[
          { borderRadius: size / 2, padding: ring ? 2 : 0, backgroundColor: ring ?? 'transparent' },
        ]}>
        <Avatar source={avatar || account?.avatar} name={account?.username ?? username} size={ring ? size - 4 : size} />
      </View>
      {online ? (
        <View style={{ position: 'absolute', right: 0, bottom: 0 }}>
          <PresenceDot online size={Math.max(10, Math.round(size * 0.24))} />
        </View>
      ) : null}
    </View>
  );
}

/** A group photo, or the first two member avatars stacked. */
export function GroupAvatar({
  thread,
  size = 56,
  online = false,
}: {
  thread: DmThread;
  size?: number;
  online?: boolean;
}) {
  const theme = useTheme();
  const me = useProfileStore((state) => state.me);
  const others = thread.members.filter((member) => member !== me);
  // The group photo lives on the thread; when empty, stack real member photos.
  if (thread.avatar) {
    return (
      <Image
        source={{ uri: thread.avatar }}
        style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: theme.skeleton }}
      />
    );
  }
  if (others.length === 0) {
    return <PersonAvatar username={me} size={size} />;
  }
  const small = Math.round(size * 0.68);
  return (
    <View style={{ width: size, height: size }}>
      <View style={{ position: 'absolute', left: 0, top: 0 }}>
        <PersonAvatar username={others[0]} size={small} />
      </View>
      <View
        style={{
          position: 'absolute',
          right: 0,
          bottom: 0,
          borderRadius: small / 2,
          borderWidth: 2,
          borderColor: theme.background,
        }}>
        <PersonAvatar username={others[1] ?? others[0]} size={small - 4} />
      </View>
    </View>
  );
}

/** Thread avatar: group stack or one person. */
export function ThreadAvatar({
  thread,
  size = 56,
  online = false,
}: {
  thread: DmThread;
  size?: number;
  online?: boolean;
}) {
  const me = useProfileStore((state) => state.me);
  if (thread.kind === 'group') return <GroupAvatar thread={thread} size={size} />;
  const other = thread.members.find((member) => member !== me) ?? me;
  return <PersonAvatar username={other} size={size} online={online} avatar={thread.avatar} />;
}

/** The prominent inbox search field. It is a button that opens /direct/search. */
export function SearchPill({
  placeholder = 'Search',
  onPress,
  value,
  onChangeText,
  autoFocus = false,
}: {
  placeholder?: string;
  onPress?: () => void;
  value?: string;
  onChangeText?: (text: string) => void;
  autoFocus?: boolean;
}) {
  const theme = useTheme();
  const { gutter } = useLayout();
  const content = (
    <View
      style={[
        styles.search,
        { backgroundColor: theme.dmInput, borderColor: theme.border, marginHorizontal: gutter },
      ]}>
      <Ionicons name="search" size={18} color={theme.textMuted} />
      <TextInputProxy
        placeholder={placeholder}
        value={value}
        onChangeText={onChangeText}
        autoFocus={autoFocus}
        editable={!onPress}
        color={theme.text}
        placeholderColor={theme.textMuted}
      />
    </View>
  );
  if (!onPress) return content;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={placeholder}>
      <View pointerEvents="none">{content}</View>
    </Pressable>
  );
}

/**
 * `TextInput` inside the pill. Kept in this file so the search field is the
 * same on every screen.
 */
function TextInputProxy({
  placeholder,
  value,
  onChangeText,
  autoFocus,
  editable,
  color,
  placeholderColor,
}: {
  placeholder: string;
  value?: string;
  onChangeText?: (text: string) => void;
  autoFocus?: boolean;
  editable: boolean;
  color: string;
  placeholderColor: string;
}) {
  return (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor={placeholderColor}
      autoFocus={autoFocus}
      editable={editable}
      style={[styles.searchInput, { color }]}
      autoCapitalize="none"
      autoCorrect={false}
      returnKeyType="search"
    />
  );
}

/** Friendly state for an empty inbox, request list or media tab. */
export function EmptyDm({
  icon = 'chatbubble-ellipses-outline',
  title,
  text,
  actionLabel,
  onAction,
}: {
  icon?: keyof typeof Ionicons.glyphMap;
  title: string;
  text?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const theme = useTheme();
  return (
    <View style={styles.empty}>
      <View style={[styles.emptyIcon, { borderColor: theme.border }]}>
        <Ionicons name={icon} size={34} color={theme.text} />
      </View>
      <Text style={[styles.emptyTitle, { color: theme.text }]}>{title}</Text>
      {text ? <Text style={[styles.emptyText, { color: theme.textMuted }]}>{text}</Text> : null}
      {actionLabel && onAction ? (
        <Pressable
          onPress={onAction}
          style={[styles.emptyButton, { backgroundColor: theme.accent }]}
          accessibilityRole="button">
          <Text style={[styles.emptyButtonText, { color: theme.onAccent }]}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** One choice from a short list, used by the message settings. */
export type ChoiceOption<T extends string> = { value: T; label: string; detail?: string };

export function ChoiceSheet<T extends string>({
  visible,
  title,
  options,
  value,
  onSelect,
  onClose,
}: {
  visible: boolean;
  title: string;
  options: ChoiceOption<T>[];
  value: T;
  onSelect: (value: T) => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.sheetRoot}>
        <Pressable style={styles.sheetBackdrop} onPress={onClose} accessibilityLabel="Close" />
        <View
          style={[
            styles.sheet,
            { backgroundColor: theme.background, borderColor: theme.border, paddingBottom: insets.bottom + 12 },
          ]}>
          <View style={[styles.handle, { backgroundColor: theme.border }]} />
          <Text style={[styles.sheetTitle, { color: theme.text }]}>{title}</Text>
          <ScrollView bounces={false}>
            {options.map((option) => {
              const active = option.value === value;
              return (
                <Pressable
                  key={option.value}
                  onPress={() => {
                    onSelect(option.value);
                    onClose();
                  }}
                  style={[styles.choice, { borderBottomColor: theme.border }]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.choiceLabel, { color: theme.text }]}>{option.label}</Text>
                    {option.detail ? (
                      <Text style={[styles.choiceDetail, { color: theme.textMuted }]}>{option.detail}</Text>
                    ) : null}
                  </View>
                  {active ? <Ionicons name="checkmark" size={22} color={theme.accent} /> : null}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 40,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    marginTop: 8,
  },
  searchInput: { flex: 1, fontSize: 15, paddingVertical: 0 },
  empty: { alignItems: 'center', paddingHorizontal: 40, paddingVertical: 56 },
  emptyIcon: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emptyTitle: { fontSize: 17, fontWeight: '700', textAlign: 'center' },
  emptyText: { fontSize: 14, textAlign: 'center', marginTop: 6, lineHeight: 20 },
  emptyButton: { marginTop: 20, minHeight: 48, borderRadius: 10, paddingHorizontal: 22, justifyContent: 'center' },
  emptyButtonText: { fontSize: 14, fontWeight: '700' },
  sheetRoot: { flex: 1, justifyContent: 'flex-end' },
  sheetBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0, 0, 0, 0.45)' },
  sheet: {
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
    paddingHorizontal: 16,
    maxHeight: '80%',
  },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, marginBottom: 12 },
  sheetTitle: { fontSize: 16, fontWeight: '700', marginBottom: 8, textAlign: 'center' },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 54,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  choiceLabel: { fontSize: 15 },
  choiceDetail: { fontSize: 12, marginTop: 2, lineHeight: 17 },
});
