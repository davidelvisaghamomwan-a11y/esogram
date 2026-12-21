import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState, type ComponentProps } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { PostAudience } from '@/lib/api';
import {
  fetchMutualFriends,
  type MutualFriend,
  type PostPrivacySettings,
} from '@/lib/postPrivacy';
import { useProfileStore } from '@/store/profileStore';

type Icon = ComponentProps<typeof Ionicons>['name'];
type Page = 'main' | 'friends' | 'disclosure' | 'ai';

const PINK = '#FF2856';
const INK = '#111111';
const GREY = '#7A7A7A';
const CARD = '#F7F7F7';
const CYAN = '#00C2D8';

const AUDIENCE_OPTIONS: {
  value: PostAudience;
  label: string;
  icon: Icon;
  subtitle?: string;
}[] = [
  { value: 'EVERYONE', label: 'Everyone', icon: 'globe-outline' },
  { value: 'FRIENDS', label: 'Friends', icon: 'people-outline' },
  { value: 'SUBSCRIBERS', label: 'Subscribers', icon: 'person-add-outline', subtitle: 'You can set a preview for non-subscribers after tapping the "Next" button.' },
  { value: 'ONLY_ME', label: 'Only you', icon: 'lock-closed-outline' },
];

export function PostPrivacySheet({
  visible,
  settings,
  onChange,
  onClose,
}: {
  visible: boolean;
  settings: PostPrivacySettings;
  onChange: (patch: Partial<PostPrivacySettings>) => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const username = useProfileStore((state) => state.me);
  const [page, setPage] = useState<Page>('main');
  const [friendCount, setFriendCount] = useState(0);
  const [friends, setFriends] = useState<MutualFriend[]>([]);
  const [friendsLoading, setFriendsLoading] = useState(false);
  const [friendsError, setFriendsError] = useState(false);

  useEffect(() => {
    if (!visible) {
      setPage('main');
      return;
    }
    let active = true;
    if (!username) return;
    setFriendsLoading(true);
    setFriendsError(false);
    void fetchMutualFriends(username)
      .then((result) => {
        if (!active) return;
        setFriendCount(result.count);
        setFriends(result.users);
      })
      .catch(() => { if (active) setFriendsError(true); })
      .finally(() => { if (active) setFriendsLoading(false); });
    return () => { active = false; };
  }, [username, visible]);

  const disclosureOn = settings.contentDisclosure !== 'none';
  const sheetHeight = Math.round(height * 0.72);
  const title = page === 'main' ? 'Settings'
    : page === 'friends' ? 'Friends'
      : page === 'disclosure' ? 'Content disclosure'
        : 'AI-generated content';

  return (
    <Modal visible={visible} transparent animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={styles.dismiss} accessibilityRole="button" accessibilityLabel="Close Settings" onPress={onClose} />
        <View style={[styles.sheet, { height: sheetHeight, paddingBottom: insets.bottom + 12 }]}>
          <View style={styles.header}>
            {page !== 'main' ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => setPage('main')} style={styles.back}>
                <Ionicons name="chevron-back" size={24} color={INK} />
              </Pressable>
            ) : <View style={styles.back} />}
            <Text accessibilityRole="header" style={styles.title}>{title}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Close Settings" onPress={onClose} style={styles.close}>
              <Ionicons name="close" size={24} color="#555555" />
            </Pressable>
          </View>

          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator contentContainerStyle={styles.content}>
            {page === 'main' ? (
              <>
                <Text style={styles.sectionLabel}>Who can view this post</Text>
                <View style={styles.card}>
                  {AUDIENCE_OPTIONS.map((option) => {
                    const selected = settings.audience === option.value;
                    const friendsSubtitle = option.value === 'FRIENDS'
                      ? `Followers you follow back · ${friendCount} ${friendCount === 1 ? 'friend' : 'friends'}`
                      : option.subtitle;
                    return (
                      <View key={option.value} style={styles.audienceRow}>
                        <Pressable
                          accessibilityRole="radio"
                          accessibilityState={{ checked: selected }}
                          accessibilityLabel={`${option.label} audience`}
                          onPress={() => onChange({ audience: option.value })}
                          style={styles.audienceMain}>
                          <Ionicons name={option.icon} size={23} color={INK} />
                          <View style={styles.audienceText}>
                            <Text style={styles.rowLabel}>{option.label}</Text>
                            {friendsSubtitle ? (
                              option.value === 'FRIENDS' ? (
                                <Pressable
                                  accessibilityRole="button"
                                  accessibilityLabel="Open mutual friends list"
                                  onPress={() => setPage('friends')}
                                  style={styles.friendsSubtitleButton}>
                                  <Text style={styles.rowSubtitle}>{friendsSubtitle}</Text>
                                  <Ionicons name="chevron-forward" size={16} color={GREY} />
                                </Pressable>
                              ) : (
                                <Text style={styles.rowSubtitle}>{friendsSubtitle}</Text>
                              )
                            ) : null}
                          </View>
                        </Pressable>
                        <Pressable
                          accessibilityRole="radio"
                          accessibilityState={{ checked: selected }}
                          accessibilityLabel={selected ? `${option.label} selected` : `Select ${option.label}`}
                          onPress={() => onChange({ audience: option.value })}
                          hitSlop={10}
                          style={styles.radioHit}>
                          <View style={[styles.radio, selected && styles.radioOn]}>
                            {selected ? <View style={styles.radioDot} /> : null}
                          </View>
                        </Pressable>
                      </View>
                    );
                  })}
                </View>

                <Text style={styles.sectionLabel}>Video privacy</Text>
                <View style={styles.card}>
                  <View style={styles.toggleRow}>
                    <Ionicons name="chatbubble-outline" size={22} color={INK} />
                    <View style={styles.toggleText}>
                      <Text style={styles.rowLabel}>Allow comments</Text>
                    </View>
                    <Switch
                      accessibilityLabel="Allow comments"
                      value={settings.allowComments}
                      onValueChange={(value) => onChange({ allowComments: value })}
                      trackColor={{ false: '#D9D9D9', true: CYAN }}
                      thumbColor="#FFFFFF"
                      ios_backgroundColor="#D9D9D9"
                    />
                  </View>
                  <View style={styles.toggleRow}>
                    <Ionicons name="play-circle-outline" size={23} color={settings.allowReuse ? INK : '#AFAFAF'} />
                    <View style={styles.toggleText}>
                      <Text style={[styles.rowLabel, !settings.allowReuse && styles.rowLabelOff]}>Allow reuse of content</Text>
                      <Text style={styles.rowSubtitle}>Duet, Stitch, stickers, and add to Story</Text>
                    </View>
                    <Switch
                      accessibilityLabel="Allow reuse of content"
                      value={settings.allowReuse}
                      onValueChange={(value) => onChange({ allowReuse: value })}
                      trackColor={{ false: '#D9D9D9', true: CYAN }}
                      thumbColor="#FFFFFF"
                      ios_backgroundColor="#D9D9D9"
                    />
                  </View>
                </View>

                <Text style={styles.sectionLabel}>Advanced settings</Text>
                <View style={styles.card}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Content disclosure"
                    onPress={() => setPage('disclosure')}
                    style={styles.disclosureRow}>
                    <Ionicons name="newspaper-outline" size={22} color={INK} />
                    <View style={styles.toggleText}>
                      <Text style={styles.rowLabel}>Content disclosure</Text>
                      <Text style={styles.rowSubtitle}>Posts without proper disclosure may be restricted or removed</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={20} color={GREY} />
                  </Pressable>
                  <View style={styles.toggleRow}>
                    <Ionicons name="hardware-chip-outline" size={22} color={INK} />
                    <View style={styles.toggleText}>
                      <Text style={styles.rowLabel}>AI-generated content</Text>
                      <Text style={styles.rowSubtitle}>
                        Add this label to tell viewers your content was generated or edited with AI.{' '}
                        <Text accessibilityRole="link" onPress={() => setPage('ai')} style={styles.learnMore}>Learn more</Text>
                      </Text>
                    </View>
                    <Switch
                      accessibilityLabel="AI-generated content"
                      value={settings.aiGenerated}
                      onValueChange={(value) => onChange({ aiGenerated: value })}
                      trackColor={{ false: '#D9D9D9', true: CYAN }}
                      thumbColor="#FFFFFF"
                      ios_backgroundColor="#D9D9D9"
                    />
                  </View>
                </View>
              </>
            ) : null}

            {page === 'friends' ? (
              <>
                <Text style={styles.sectionLabel}>Followers you follow back · {friendCount} {friendCount === 1 ? 'friend' : 'friends'}</Text>
                <View style={styles.card}>
                  {friendsLoading ? <ActivityIndicator color={PINK} style={styles.loader} /> : null}
                  {!friendsLoading && friendsError ? <Text style={styles.rowSubtitle}>Could not load friends. Try again.</Text> : null}
                  {!friendsLoading && !friendsError && friends.length === 0 ? (
                    <Text style={styles.rowSubtitle}>No mutual friends yet. Follow people and they appear here when they follow you back.</Text>
                  ) : null}
                  {friends.map((friend) => (
                    <View key={friend.id || friend.username} style={styles.friendRow}>
                      {friend.avatarUrl ? <Image source={{ uri: friend.avatarUrl }} style={styles.avatar} /> :
                        <View style={[styles.avatar, styles.avatarFallback]}><Ionicons name="person" size={18} color={GREY} /></View>}
                      <View style={styles.friendText}>
                        <Text style={styles.friendName}>{friend.displayName || friend.username}</Text>
                        <Text style={styles.rowSubtitle}>@{friend.username}</Text>
                      </View>
                    </View>
                  ))}
                </View>
              </>
            ) : null}

            {page === 'disclosure' ? (
              <>
                <View style={styles.card}>
                  <View style={styles.toggleRow}>
                    <Ionicons name="newspaper-outline" size={22} color={INK} />
                    <View style={styles.toggleText}>
                      <Text style={styles.rowLabel}>Promote a brand/product/service</Text>
                    </View>
                    <Switch
                      accessibilityLabel="Promote a brand/product/service"
                      value={disclosureOn}
                      onValueChange={(value) => onChange({ contentDisclosure: value ? 'own_brand' : 'none' })}
                      trackColor={{ false: '#D9D9D9', true: CYAN }}
                      thumbColor="#FFFFFF"
                      ios_backgroundColor="#D9D9D9"
                    />
                  </View>
                  {disclosureOn ? (
                    <>
                      <Pressable
                        accessibilityRole="radio"
                        accessibilityState={{ checked: settings.contentDisclosure === 'own_brand' }}
                        onPress={() => onChange({ contentDisclosure: 'own_brand' })}
                        style={styles.brandRow}>
                        <View style={[styles.radio, settings.contentDisclosure === 'own_brand' && styles.radioOn]}>
                          {settings.contentDisclosure === 'own_brand' ? <View style={styles.radioDot} /> : null}
                        </View>
                        <View style={styles.toggleText}>
                          <Text style={styles.rowLabel}>My own brand</Text>
                          <Text style={styles.rowSubtitle}>Adds the label “Paid partnership”</Text>
                        </View>
                      </Pressable>
                      <Pressable
                        accessibilityRole="radio"
                        accessibilityState={{ checked: settings.contentDisclosure === 'third_party' }}
                        onPress={() => onChange({ contentDisclosure: 'third_party' })}
                        style={styles.brandRow}>
                        <View style={[styles.radio, settings.contentDisclosure === 'third_party' && styles.radioOn]}>
                          {settings.contentDisclosure === 'third_party' ? <View style={styles.radioDot} /> : null}
                        </View>
                        <View style={styles.toggleText}>
                          <Text style={styles.rowLabel}>Third-party brand</Text>
                          <Text style={styles.rowSubtitle}>Adds the label “Promotional content”</Text>
                        </View>
                      </Pressable>
                    </>
                  ) : null}
                </View>
                <Text style={styles.helpText}>Posts without proper disclosure may be restricted or removed.</Text>
              </>
            ) : null}

            {page === 'ai' ? (
              <>
                <View style={styles.card}>
                  <Text style={styles.rowLabel}>About AI-generated content</Text>
                  <Text style={styles.helpText}>
                    Turn on “AI-generated content” when a photo, video or audio was generated or edited with AI.
                    The post shows an “AI-generated” label so viewers know how it was made.
                  </Text>
                </View>
              </>
            ) : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'flex-end' },
  dismiss: { flex: 1 },
  sheet: { width: '100%', backgroundColor: '#FFFFFF', borderTopLeftRadius: 26, borderTopRightRadius: 26, overflow: 'hidden' },
  header: { height: 62, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16 },
  back: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  title: { position: 'absolute', left: 70, right: 70, textAlign: 'center', color: INK, fontSize: 21, fontWeight: '800' },
  close: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#F0F0F0', alignItems: 'center', justifyContent: 'center' },
  content: { paddingHorizontal: 16, paddingBottom: 24, gap: 12 },
  sectionLabel: { color: GREY, fontSize: 16, fontWeight: '700', marginTop: 4, marginLeft: 2 },
  card: { backgroundColor: CARD, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 4 },
  audienceRow: { minHeight: 68, flexDirection: 'row', alignItems: 'center', paddingVertical: 10 },
  audienceMain: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  audienceText: { flex: 1, minWidth: 0, gap: 4 },
  friendsSubtitleButton: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 2 },
  rowLabel: { color: INK, fontSize: 17, fontWeight: '700' },
  rowLabelOff: { color: '#AFAFAF' },
  rowSubtitle: { color: GREY, fontSize: 14, lineHeight: 20 },
  learnMore: { color: INK, fontWeight: '800' },
  radioHit: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  radio: { width: 25, height: 25, borderRadius: 13, borderWidth: 2, borderColor: '#B8B8B8', alignItems: 'center', justifyContent: 'center', backgroundColor: 'transparent' },
  radioOn: { borderColor: PINK, backgroundColor: PINK },
  radioDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: '#FFFFFF' },
  toggleRow: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  toggleText: { flex: 1, minWidth: 0, gap: 4 },
  disclosureRow: { minHeight: 82, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  brandRow: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  loader: { marginVertical: 20 },
  friendRow: { minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  avatar: { width: 42, height: 42, borderRadius: 21 },
  avatarFallback: { backgroundColor: '#E5E5E5', alignItems: 'center', justifyContent: 'center' },
  friendText: { flex: 1, minWidth: 0, gap: 2 },
  friendName: { color: INK, fontSize: 16, fontWeight: '700' },
  helpText: { color: GREY, fontSize: 14, lineHeight: 20, paddingHorizontal: 4 },
});
