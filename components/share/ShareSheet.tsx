/**
 * The dark share sheet: search, Create group, a person per row with a circle to
 * pick, and the round action buttons along the bottom.
 *
 * It is dark in both app themes, like the reference sheet, because it opens
 * over a photo and the photo should stay the brightest thing on screen.
 *
 * Why a Modal: every caller (a feed post, a reel, a profile) opens it over its
 * own screen, and the backdrop lets that screen stay visible behind the sheet.
 */
import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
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

export type SharePerson = {
  username: string;
  /** Display name, shown above the handle when there is one. */
  name?: string;
  avatar?: string;
};

type Props = {
  visible: boolean;
  onClose: () => void;
  people: SharePerson[];
  /** Send the item to the people the user picked. */
  onSend: (usernames: string[]) => void;
  onCreateGroup?: () => void;
  onAddToStory?: () => void;
  /** Third-party or system share. The label matches the app that opens. */
  onShare?: () => void;
  onCopyLink?: () => void;
  /** Extra action, for example WhatsApp. */
  onWhatsApp?: () => void;
  subject?: string;
};

const C = {
  sheet: '#262626',
  row: '#262626',
  input: '#3A3A3C',
  border: '#3A3A3C',
  text: '#FFFFFF',
  muted: '#A8A8A8',
  accent: '#0095F6',
} as const;

export function ShareSheet({
  visible,
  onClose,
  people,
  onSend,
  onCreateGroup,
  onAddToStory,
  onShare,
  onCopyLink,
  onWhatsApp,
  subject = 'Send',
}: Props) {
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<string[]>([]);

  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return people;
    return people.filter(
      (person) =>
        person.username.toLowerCase().includes(needle) ||
        (person.name ?? '').toLowerCase().includes(needle)
    );
  }, [people, query]);

  const toggle = (username: string) =>
    setPicked((current) =>
      current.includes(username)
        ? current.filter((item) => item !== username)
        : [...current, username]
    );

  const close = () => {
    setQuery('');
    setPicked([]);
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <Pressable style={styles.backdrop} onPress={close} accessibilityLabel="Close share sheet" />
      <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 10) }]}>
        <View style={styles.handle} />

        <View style={styles.searchRow}>
          <Ionicons name="search" size={20} color={C.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search"
            placeholderTextColor={C.muted}
            style={styles.searchInput}
            accessibilityLabel="Search people"
          />
          {picked.length > 0 ? (
            <Pressable
              onPress={() => {
                onSend(picked);
                close();
              }}
              accessibilityRole="button"
              accessibilityLabel={`Send to ${picked.length} people`}>
              <Text style={styles.sendText}>
                Send{picked.length > 1 ? ` (${picked.length})` : ''}
              </Text>
            </Pressable>
          ) : (
            <Ionicons name="person-add-outline" size={22} color={C.muted} />
          )}
        </View>

        <ScrollView
          style={styles.list}
          contentContainerStyle={styles.listContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          {onCreateGroup ? (
            <Pressable
              onPress={onCreateGroup}
              style={styles.row}
              accessibilityRole="button"
              accessibilityLabel="Create group">
              <View style={styles.groupCircle}>
                <Ionicons name="person-add-outline" size={22} color={C.text} />
              </View>
              <Text style={styles.groupLabel}>Create group</Text>
            </Pressable>
          ) : null}

          {shown.map((person) => {
            const on = picked.includes(person.username);
            return (
              <Pressable
                key={person.username}
                onPress={() => toggle(person.username)}
                style={styles.row}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`Send to ${person.username}`}>
                <EsogramAvatar
                  imageUrl={person.avatar}
                  username={person.username}
                  size={48}
                />
                <View style={styles.personText}>
                  {person.name ? (
                    <>
                      <Text style={styles.personName} numberOfLines={1}>
                        {person.name}
                      </Text>
                      <Text style={styles.personHandle} numberOfLines={1}>
                        {person.username}
                      </Text>
                    </>
                  ) : (
                    <Text style={styles.personName} numberOfLines={1}>
                      {person.username}
                    </Text>
                  )}
                </View>
                <View style={[styles.circle, on ? styles.circleOn : null]}>
                  {on ? <Ionicons name="checkmark" size={16} color="#FFFFFF" /> : null}
                </View>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.actionsRow}>
          {onAddToStory ? (
            <Action label="Add to story" icon="add-circle-outline" onPress={onAddToStory} />
          ) : null}
          {onWhatsApp ? <Action label="WhatsApp" icon="logo-whatsapp" onPress={onWhatsApp} /> : null}
          {onShare ? <Action label="Share" icon="share-outline" onPress={onShare} /> : null}
          {onCopyLink ? <Action label="Copy link" icon="link-outline" onPress={onCopyLink} /> : null}
        </View>

        <Text style={styles.footnote} numberOfLines={1}>
          {subject}
        </Text>
      </View>
    </Modal>
  );
}

function Action({
  label,
  icon,
  onPress,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={styles.action}
      accessibilityRole="button"
      accessibilityLabel={label}>
      <View style={styles.actionCircle}>
        <Ionicons name={icon} size={24} color={C.text} />
      </View>
      <Text style={styles.actionLabel} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: {
    backgroundColor: C.sheet,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingTop: 8,
    maxHeight: '82%',
  },
  handle: {
    alignSelf: 'center',
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#6B6B6B',
    marginBottom: 14,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 16,
    paddingHorizontal: 12,
    height: 46,
    borderRadius: 10,
    backgroundColor: C.input,
  },
  searchInput: { flex: 1, color: C.text, fontSize: 15, paddingVertical: 0 },
  sendText: { color: C.accent, fontSize: 15, fontWeight: '700' },
  list: { flexGrow: 0 },
  listContent: { paddingTop: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    minHeight: 64,
  },
  groupCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: '#B0B0B0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  groupLabel: { color: C.text, fontSize: 15, fontWeight: '700' },
  personText: { flex: 1, minWidth: 0 },
  personName: { color: C.text, fontSize: 15, fontWeight: '700' },
  personHandle: { color: C.muted, fontSize: 13, marginTop: 1 },
  circle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: '#B0B0B0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleOn: { backgroundColor: C.accent, borderColor: C.accent },
  actionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: C.border,
    marginTop: 6,
  },
  action: { flex: 1, alignItems: 'center', gap: 6 },
  actionCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: C.input,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionLabel: { color: C.text, fontSize: 12, fontWeight: '600' },
  footnote: { color: C.muted, fontSize: 11, textAlign: 'center', paddingTop: 8 },
});
