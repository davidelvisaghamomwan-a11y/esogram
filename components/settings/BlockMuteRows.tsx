/**
 * Shared rows for the Blocked, Muted and Restricted lists.
 *
 * Design tokens from the brief:
 *   avatar 44, gap 12, row padding 12, button 32, radius 8, toggle 32x20.
 *   Block red #FF3040, block background #FFF0F0, action blue #0095F6,
 *   grey button #EFEFEF, border #DBDBDB.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useTheme } from '@/lib/theme';
import {
  blockedAgo,
  muteSummary,
  mutedAgo,
  type BlockedUser,
  type MuteTab,
  type MutedUser,
} from '@/data/mockBlockedMuted';

export const ACTION_BLUE = '#0095F6';
export const BLOCK_RED = '#FF3040';
export const BLOCK_BG = '#FFF0F0';
export const MUTE_BG = '#EFEFEF';
export const HAIRLINE = '#DBDBDB';

export function BlockMuteInfoCard({
  icon = 'lock-closed-outline',
  text,
  tone = 'grey',
}: {
  icon?: keyof typeof Ionicons.glyphMap;
  text: string;
  tone?: 'grey' | 'red';
}) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.info,
        {
          backgroundColor: tone === 'red' ? BLOCK_BG : theme.surface,
          borderColor: tone === 'red' ? '#FFD1D5' : theme.border,
        },
      ]}>
      <Ionicons name={icon} size={20} color={tone === 'red' ? BLOCK_RED : theme.textMuted} />
      <Text style={[styles.infoText, { color: theme.textMuted }]}>{text}</Text>
    </View>
  );
}

export function BlockMuteSearch({
  value,
  onChangeText,
  placeholder,
}: {
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.search, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <Ionicons name="search" size={18} color={theme.textMuted} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.textMuted}
        style={[styles.searchInput, { color: theme.text }]}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
      />
      {value ? (
        <Pressable onPress={() => onChangeText('')} hitSlop={8} accessibilityLabel="Clear search">
          <Ionicons name="close-circle" size={18} color={theme.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function BlockMuteButton({
  label,
  onPress,
  tone = 'blue',
}: {
  label: string;
  onPress: () => void;
  tone?: 'blue' | 'red' | 'grey';
}) {
  const background = tone === 'red' ? BLOCK_RED : tone === 'grey' ? MUTE_BG : ACTION_BLUE;
  const color = tone === 'grey' ? '#000000' : '#FFFFFF';
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: background, opacity: pressed ? 0.75 : 1 },
      ]}
      accessibilityRole="button"
      accessibilityLabel={label}>
      <Text style={[styles.buttonText, { color }]}>{label}</Text>
    </Pressable>
  );
}

export function BlockedAccountRow({
  entry,
  name,
  avatar,
  onPress,
  onLongPress,
  onUnblock,
}: {
  entry: BlockedUser;
  name: string;
  avatar: string;
  onPress: () => void;
  onLongPress: () => void;
  onUnblock: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      style={[styles.row, { borderBottomColor: theme.border }]}
      accessibilityRole="button"
      accessibilityLabel={`${entry.username}, blocked ${blockedAgo(entry.blockedAt)}`}>
      <View style={styles.avatarWrap}>
        <Image source={{ uri: avatar }} style={styles.avatar} />
        <View style={styles.avatarVeil} />
        <View style={styles.avatarBan}>
          <Ionicons name="ban" size={15} color="#FFFFFF" />
        </View>
      </View>
      <View style={styles.body}>
        <Text style={[styles.username, { color: theme.text }]} numberOfLines={1}>
          {entry.username}
        </Text>
        <Text style={[styles.name, { color: theme.textMuted }]} numberOfLines={1}>
          {name}
        </Text>
        <Text style={[styles.meta, { color: theme.textMuted }]} numberOfLines={1}>
          Blocked {blockedAgo(entry.blockedAt)}
        </Text>
      </View>
      <BlockMuteButton label="Unblock" onPress={onUnblock} />
    </Pressable>
  );
}

export function MutedAccountRow({
  user,
  name,
  avatar,
  verified,
  onPress,
  onLongPress,
  onUnmute,
}: {
  user: MutedUser;
  name: string;
  avatar: string;
  verified?: boolean;
  onPress: () => void;
  onLongPress: () => void;
  onUnmute: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      style={[styles.row, { borderBottomColor: theme.border }]}
      accessibilityRole="button"
      accessibilityLabel={`${user.username}, ${muteSummary(user)}`}>
      <Image source={{ uri: avatar }} style={styles.avatar} />
      <View style={styles.body}>
        <View style={styles.nameLine}>
          <Text style={[styles.username, { color: theme.text }]} numberOfLines={1}>
            {user.username}
          </Text>
          {verified ? <Ionicons name="checkmark-circle" size={14} color={ACTION_BLUE} /> : null}
        </View>
        <Text style={[styles.name, { color: theme.textMuted }]} numberOfLines={1}>
          {name}
        </Text>
        <Text style={[styles.meta, { color: theme.textMuted }]} numberOfLines={1}>
          {muteSummary(user)}
        </Text>
        <Text style={[styles.meta, { color: theme.textMuted }]} numberOfLines={1}>
          Muted {mutedAgo(user.mutedAt)}
        </Text>
      </View>
      <BlockMuteButton label="Unmute" onPress={onUnmute} />
    </Pressable>
  );
}

export function MutedTabs({
  active,
  onChange,
}: {
  active: MuteTab;
  onChange: (tab: MuteTab) => void;
}) {
  const theme = useTheme();
  const tabs: { key: MuteTab; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'stories', label: 'Stories' },
    { key: 'posts', label: 'Posts' },
    { key: 'notes', label: 'Notes' },
  ];
  return (
    <View style={[styles.tabs, { borderBottomColor: theme.border }]}>
      {tabs.map((tab) => {
        const on = tab.key === active;
        return (
          <Pressable
            key={tab.key}
            onPress={() => onChange(tab.key)}
            style={[styles.tab, on && { borderBottomColor: theme.text }]}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}>
            <Text style={[styles.tabText, { color: on ? theme.text : theme.textMuted }]}>
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function EmptyBlockMute({
  icon,
  title,
  text,
  actionLabel,
  onAction,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  text: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const theme = useTheme();
  return (
    <View style={styles.empty}>
      <View style={[styles.emptyCircle, { backgroundColor: theme.surface }]}>
        <Ionicons name={icon} size={38} color={theme.textMuted} />
      </View>
      <Text style={[styles.emptyTitle, { color: theme.text }]}>{title}</Text>
      <Text style={[styles.emptyText, { color: theme.textMuted }]}>{text}</Text>
      {actionLabel && onAction ? (
        <View style={styles.emptyAction}>
          <BlockMuteButton label={actionLabel} onPress={onAction} />
        </View>
      ) : null}
    </View>
  );
}

export function MuteToggleRow({
  title,
  description,
  value,
  onChange,
}: {
  title: string;
  description: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.toggleRow, { borderBottomColor: theme.border }]}>
      <View style={styles.body}>
        <Text style={[styles.toggleTitle, { color: theme.text }]}>{title}</Text>
        <Text style={[styles.toggleText, { color: theme.textMuted }]}>{description}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ true: ACTION_BLUE, false: HAIRLINE }}
        thumbColor="#FFFFFF"
        accessibilityLabel={title}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  info: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 8,
    padding: 12,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
  },
  infoText: { flex: 1, fontSize: 13, lineHeight: 18 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginVertical: 8,
    paddingHorizontal: 12,
    minHeight: 40,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  searchInput: { flex: 1, fontSize: 14, paddingVertical: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  avatarWrap: { width: 44, height: 44 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#EFEFEF' },
  avatarVeil: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.38)',
  },
  avatarBan: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#737373',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  body: { flex: 1, minWidth: 0, gap: 1 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  username: { fontSize: 14, fontWeight: '700' },
  name: { fontSize: 14 },
  meta: { fontSize: 12, marginTop: 1 },
  button: {
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { fontSize: 14, fontWeight: '700' },
  tabs: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabText: { fontSize: 13, fontWeight: '700' },
  empty: { alignItems: 'center', paddingHorizontal: 32, paddingTop: 48, gap: 8 },
  emptyCircle: {
    width: 92,
    height: 92,
    borderRadius: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: { fontSize: 17, fontWeight: '700', marginTop: 6 },
  emptyText: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  emptyAction: { width: 200, marginTop: 10 },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  toggleTitle: { fontSize: 15, fontWeight: '600' },
  toggleText: { fontSize: 13, lineHeight: 18, marginTop: 2 },
});
