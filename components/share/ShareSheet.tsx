/**
 * Share sheet for a post, a reel or a profile.
 *
 * The shape follows the reference: a light sheet 70% high with a handle,
 * "Share" and an X, a "To: Search" pill, "Send to friends" with one Send
 * button per row, and four quick actions along the bottom.
 *
 * A row sends to one person and becomes "Sent" with a check mark; the sheet
 * stays open so the same post can go to several friends in a row. Every colour
 * comes from `useTheme()`, so light and dark mode both read well.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EsogramAvatar } from '@/components/EsogramAvatar';
import { useTheme } from '@/lib/theme';

export type SharePerson = {
  username: string;
  /** Display name, shown under the handle when there is one. */
  name?: string;
  avatar?: string;
  /** "Active now" / "Active 1h ago"; leave out to hide the line. */
  status?: string;
};

type Props = {
  visible: boolean;
  onClose: () => void;
  people: SharePerson[];
  /** Send the item to one person. The row shows "Sent" after this resolves. */
  onSendTo: (username: string) => void | Promise<void>;
  onCopyLink?: () => void;
  onAddToStory?: () => void;
  onWhatsApp?: () => void;
  onSaveToPlaylist?: () => void;
  onDuet?: () => void;
  onStitch?: () => void;
  /** The system share sheet, behind the "More" button. */
  onShare?: () => void;
};

export function ShareSheet({
  visible,
  onClose,
  people,
  onSendTo,
  onCopyLink,
  onAddToStory,
  onWhatsApp,
  onSaveToPlaylist,
  onDuet,
  onStitch,
  onShare,
}: Props) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const [sent, setSent] = useState<string[]>([]);
  const [notice, setNotice] = useState('');

  // Every open starts clean, even after the sheet was closed with the backdrop.
  useEffect(() => {
    if (!visible) {
      setQuery('');
      setSent([]);
      setNotice('');
    }
  }, [visible]);

  const copyLink = async () => {
    if (!onCopyLink) return;
    await onCopyLink();
    setNotice('Link copied');
    setTimeout(() => setNotice(''), 1800);
  };

  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return people;
    return people.filter(
      (person) =>
        person.username.toLowerCase().includes(needle) ||
        (person.name ?? '').toLowerCase().includes(needle)
    );
  }, [people, query]);

  const send = async (username: string) => {
    if (sent.includes(username)) return;
    setSent((current) => [...current, username]);
    try {
      await onSendTo(username);
    } catch {
      setSent((current) => current.filter((item) => item !== username));
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable
          style={styles.backdrop}
          onPress={onClose}
          accessibilityLabel="Close share sheet"
        />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.background,
              borderColor: theme.border,
              paddingBottom: Math.max(insets.bottom, 12),
            },
          ]}>
          <View style={[styles.handle, { backgroundColor: theme.border }]} />

          <View style={styles.titleRow}>
            <View style={styles.titleSide} />
            <Text style={[styles.title, { color: theme.text }]}>Share</Text>
            <Pressable
              onPress={onClose}
              style={styles.titleSide}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Close">
              <Ionicons name="close" size={24} color={theme.text} />
            </Pressable>
          </View>

          <View
            style={[
              styles.search,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}>
            <Ionicons name="search" size={18} color={theme.textMuted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="To: Search"
              placeholderTextColor={theme.textMuted}
              style={[styles.searchInput, { color: theme.text }]}
              autoCapitalize="none"
              autoCorrect={false}
              accessibilityLabel="Search friends"
            />
          </View>

          <Text style={[styles.heading, { color: theme.text }]}>Send to friends</Text>

          <ScrollView
            style={styles.list}
            contentContainerStyle={styles.listContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}>
            {shown.map((person) => {
              const isSent = sent.includes(person.username);
              return (
                <View key={person.username} style={styles.row}>
                  <EsogramAvatar
                    imageUrl={person.avatar}
                    username={person.username}
                    size={44}
                  />
                  <View style={styles.personText}>
                    <Text style={[styles.username, { color: theme.text }]} numberOfLines={1}>
                      {person.username}
                    </Text>
                    {person.status ? (
                      <Text
                        style={[styles.status, { color: theme.textMuted }]}
                        numberOfLines={1}>
                        {person.status}
                      </Text>
                    ) : null}
                  </View>
                  <Pressable
                    onPress={() => void send(person.username)}
                    disabled={isSent}
                    accessibilityRole="button"
                    accessibilityLabel={
                      isSent ? `Sent to ${person.username}` : `Send to ${person.username}`
                    }
                    style={({ pressed }) => [
                      styles.sendButton,
                      {
                        backgroundColor: isSent ? theme.surface : theme.accent,
                        opacity: pressed ? 0.8 : 1,
                      },
                    ]}>
                    {isSent ? (
                      <>
                        <Text style={[styles.sendText, { color: theme.text }]}>Sent</Text>
                        <Ionicons name="checkmark" size={15} color={theme.text} />
                      </>
                    ) : (
                      <Text style={[styles.sendText, { color: theme.onAccent }]}>Send</Text>
                    )}
                  </Pressable>
                </View>
              );
            })}
            {shown.length === 0 ? (
              <Text style={[styles.empty, { color: theme.textMuted }]}>
                No friends match that name.
              </Text>
            ) : null}
          </ScrollView>

          {notice ? (
            <Text style={[styles.notice, { color: theme.textMuted }]}>{notice}</Text>
          ) : null}

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={[styles.actionsBar, { borderTopColor: theme.border }]}
            contentContainerStyle={styles.actions}>
            {onSaveToPlaylist ? (
              <QuickAction
                label="Save to playlist"
                icon="bookmark-outline"
                onPress={onSaveToPlaylist}
              />
            ) : null}
            {onDuet ? (
              <QuickAction
                label="Duet"
                icon="people-outline"
                onPress={onDuet}
              />
            ) : null}
            {onStitch ? (
              <QuickAction
                label="Stitch"
                icon="git-merge-outline"
                onPress={onStitch}
              />
            ) : null}
            {onCopyLink ? (
              <QuickAction
                label="Copy Link"
                icon="link-outline"
                onPress={() => void copyLink()}
              />
            ) : null}
            {onAddToStory ? (
              <QuickAction
                label="Share to Story"
                icon="logo-instagram"
                onPress={onAddToStory}
              />
            ) : null}
            {onWhatsApp ? (
              <QuickAction
                label="WhatsApp"
                icon="logo-whatsapp"
                onPress={onWhatsApp}
              />
            ) : null}
            {onShare ? (
              <QuickAction
                label="More"
                icon="ellipsis-horizontal-circle-outline"
                onPress={onShare}
              />
            ) : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function QuickAction({
  label,
  icon,
  onPress,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={styles.action}
      accessibilityRole="button"
      accessibilityLabel={label}>
      <View style={[styles.actionCircle, { backgroundColor: theme.surface }]}>
        <Ionicons name={icon} size={22} color={theme.text} />
      </View>
      <Text style={[styles.actionLabel, { color: theme.textMuted }]} numberOfLines={2}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject },
  sheet: {
    height: '70%',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
  },
  handle: {
    alignSelf: 'center',
    width: 42,
    height: 4,
    borderRadius: 2,
    marginBottom: 8,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    minHeight: 40,
  },
  titleSide: {
    width: 44,
    height: 40,
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingRight: 8,
  },
  title: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '700' },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 12,
    marginTop: 6,
    paddingHorizontal: 12,
    minHeight: 42,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  searchInput: { flex: 1, fontSize: 15, paddingVertical: 8 },
  heading: {
    fontSize: 15,
    fontWeight: '700',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 6,
  },
  list: { flex: 1 },
  listContent: { paddingBottom: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  personText: { flex: 1, minWidth: 0 },
  username: { fontSize: 15, fontWeight: '700' },
  status: { fontSize: 13, marginTop: 2 },
  sendButton: {
    minWidth: 74,
    height: 34,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 12,
  },
  sendText: { fontSize: 14, fontWeight: '700' },
  empty: { fontSize: 14, textAlign: 'center', paddingTop: 24 },
  notice: { fontSize: 12, textAlign: 'center', paddingBottom: 4 },
  actionsBar: {
    flexGrow: 0,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  actions: {
    flexDirection: 'row',
    gap: 18,
    paddingHorizontal: 14,
    paddingTop: 10,
  },
  action: { flex: 1, alignItems: 'center', gap: 6 },
  actionCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionLabel: { fontSize: 12, fontWeight: '600', textAlign: 'center' },
});
