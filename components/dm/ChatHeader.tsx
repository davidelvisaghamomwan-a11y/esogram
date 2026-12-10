/**
 * Chat header: back, face, name and one line of status, then audio call, video
 * call and info. Tapping the name or the face opens the conversation details,
 * the same as Instagram.
 */
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/lib/theme';
import type { DmThread } from '@/lib/dmData';
import { ThreadAvatar } from '@/components/dm/ui';
import { VerifiedBadge } from '@/components/verified/VerifiedBadge';

export function ChatHeader({
  thread,
  name,
  subtitle,
  online,
  username,
  verified = false,
  onBack,
  onAudioCall,
  onVideoCall,
  onOpenInfo,
  onSearch,
  callsEnabled = true,
  closeFriend = false,
  muted = false,
}: {
  thread: DmThread;
  name: string;
  subtitle: string;
  online: boolean;
  /** Handle and badge state for a one-to-one chat. Groups have no tick. */
  username?: string;
  verified?: boolean;
  onBack: () => void;
  onAudioCall: () => void;
  onVideoCall: () => void;
  onOpenInfo: () => void;
  onSearch: () => void;
  /** A message request has no calls until it is accepted. */
  callsEnabled?: boolean;
  /** Green star and label when this person is on your Close Friends list. */
  closeFriend?: boolean;
  /** Muted: the header says so, and the chat still works both ways. */
  muted?: boolean;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.header, { borderBottomColor: theme.border, backgroundColor: theme.background }]}>
      <Pressable
        onPress={onBack}
        style={styles.iconButton}
        accessibilityRole="button"
        accessibilityLabel="Back">
        <Ionicons name="chevron-back" size={26} color={theme.text} />
      </Pressable>

      <Pressable
        onPress={onOpenInfo}
        style={styles.identity}
        accessibilityRole="button"
        accessibilityLabel={`${name} details`}>
        <ThreadAvatar thread={thread} size={32} online={online} />
        <View style={styles.identityText}>
          <View style={styles.nameRow}>
            <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
              {name}
            </Text>
            <VerifiedBadge
              username={username}
              isVerified={verified}
              showUsername={false}
              size={13}
            />
            {closeFriend ? (
              <Ionicons name="star" size={12} color={theme.closeFriend} accessibilityLabel="Close friend" />
            ) : null}
          </View>
          <View style={styles.subtitleRow}>
            <Text style={[styles.subtitle, { color: theme.textMuted }]} numberOfLines={1}>
              {subtitle}
            </Text>
            {closeFriend ? (
              <Text style={[styles.closeLabel, { color: theme.closeFriend }]} numberOfLines={1}>
                Close Friend
              </Text>
            ) : null}
            {muted ? (
              <View style={styles.mutedTag}>
                <Ionicons name="notifications-off-outline" size={11} color={theme.textMuted} />
                <Text style={[styles.mutedText, { color: theme.textMuted }]}>Muted</Text>
              </View>
            ) : null}
          </View>
        </View>
      </Pressable>

      <Pressable
        onPress={onSearch}
        style={styles.iconButton}
        accessibilityRole="button"
        accessibilityLabel="Search in conversation">
        <Ionicons name="search" size={22} color={theme.text} />
      </Pressable>
      {callsEnabled ? (
        <>
          <Pressable
            onPress={onAudioCall}
            style={styles.iconButton}
            accessibilityRole="button"
            accessibilityLabel="Audio call">
            <Ionicons name="call-outline" size={23} color={theme.text} />
          </Pressable>
          <Pressable
            onPress={onVideoCall}
            style={styles.iconButton}
            accessibilityRole="button"
            accessibilityLabel="Video call">
            <Ionicons name="videocam-outline" size={25} color={theme.text} />
          </Pressable>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    paddingRight: 2,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconButton: { width: 38, height: 48, alignItems: 'center', justifyContent: 'center' },
  identity: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 48,
    marginLeft: 2,
    overflow: 'hidden',
  },
  identityText: { flex: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  name: { fontSize: 14, fontWeight: '700', flexShrink: 1 },
  subtitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 1 },
  subtitle: { fontSize: 11, flexShrink: 1 },
  closeLabel: { fontSize: 11, fontWeight: '700' },
  mutedTag: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  mutedText: { fontSize: 11 },
});
