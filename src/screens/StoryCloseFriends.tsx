/**
 * Esogram STORY — CLOSE FRIENDS Page (new design, MAIN; inside the Story Flow).
 *
 *   ┌──────────────────────────────────┐
 *   │ <       Close Friends ★          │  white #FFFFFF, black title,
 *   ├──────────────────────────────────┤  GREEN #22C55E star
 *   │ ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐  │
 *   │ │           (camera)          │  │  EMPTY user photo placeholder:
 *   │ │  USER PHOTO WILL GO HERE    │  │  #F3F4F6, dashed border, tap opens
 *   │ │          - EMPTY            │  │  the phone gallery picker
 *   │ └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘  │
 *   │ (green star) Only close friends  │  Light GREEN #DCFCE7 info box,
 *   │              can see this story.  │  GREEN #22C55E star
 *   │ [ 🔍 Search                  ]   │  #F3F4F6 bar, #9CA3AF placeholder
 *   │ (gray) User 1         [  Add  ]  │  gray #D1D5DB avatar (no face),
 *   │ (gray) User 2            ( ✓ )   │  Add = GREEN #22C55E + white text,
 *   │ (gray) User 3         [  Add  ]  │  selected = BLUE #2196F3 check
 *   │ (gray) User 4         [  Add  ]  │
 *   │ [            Done              ] │  BLUE #2196F3, white text
 *   └──────────────────────────────────┘
 *
 * No photo is hardcoded. The box is empty unless the user's own photo URI is
 * passed in, or the user picks one from the gallery on this page.
 *
 * Came from StoryAudienceEveryone (Close Friends row), StoryUpload (Close
 * Friends button), or Settings > Privacy > Close Friends.
 * Back goes to Who Can See Your Story. A user row opens that profile.
 * Done saves storyAudience = { type: 'close_friends', closeFriends, ... }.
 * Adding or removing a person is silent: no notification is sent.
 */
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNotificationStore } from '@/store/notificationStore';
import { useProfileStore } from '@/store/profileStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useCloseFriendsStore } from '@/store/closeFriendsStore';
import { setStoryAudienceDraft } from '../navigation/storyAudienceDraft';
import { fonts2026 } from '../theme/fonts2026';

const WHITE = '#FFFFFF';
const BLACK = '#000000';
const GRAY = '#9CA3AF';
const BLUE = '#2196F3';
const GREEN = '#22C55E';
const INFO_BG = '#DCFCE7';
const SEARCH_BG = '#F3F4F6';
const AVATAR_GRAY = '#D1D5DB';
const LINE = '#E5E7EB';
const BOX_BG = '#F3F4F6';
const BOX_BORDER = '#D1D5DB';

function flash(message: string) {
  useNotificationStore.getState().flash(message);
}

export default function StoryCloseFriends() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ photoUri?: string; from?: string }>();
  const from = params.from === 'settings' ? 'settings' : params.from === 'upload' ? 'upload' : 'audience';

  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const following = useProfileStore((state) => state.following[state.me]) ?? [];
  const closeFriends = useSettingsStore((state) => state.closeFriends);
  const addCloseFriend = useCloseFriendsStore((state) => state.addCloseFriend);
  const removeCloseFriend = useCloseFriendsStore((state) => state.removeCloseFriend);

  const [pickedPhoto, setPickedPhoto] = useState<string | null>(null);
  const userSelectedPhoto =
    pickedPhoto ??
    (typeof params.photoUri === 'string' && params.photoUri ? params.photoUri : null);
  const [query, setQuery] = useState('');

  const people = useMemo(() => {
    const base = following.length
      ? following
      : Object.keys(users).filter((username) => username !== me);
    return [...new Set(base)].filter((username) => username !== me);
  }, [following, users, me]);

  const visiblePeople = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return people;
    return people.filter(
      (username) =>
        username.toLowerCase().includes(needle) ||
        (users[username]?.displayName ?? '').toLowerCase().includes(needle),
    );
  }, [people, users, query]);

  const onBack = () => {
    // Back returns to Who Can See Your Story, never the feed.
    if (from !== 'settings' && router.canGoBack()) router.back();
    else router.replace('/story/audience' as never);
  };

  const pickPhoto = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        flash('Allow photo access to pick a photo.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images', 'videos'],
        quality: 0.9,
      });
      if (result.canceled || !result.assets[0]) return;
      setPickedPhoto(result.assets[0].uri);
    } catch {
      flash('Could not open the gallery.');
    }
  };

  const onAdd = async (username: string) => {
    const result = await addCloseFriend(username);
    if (result === 'failed' || result === 'none') flash('Could not update Close Friends. Try again.');
    else if (result === 'not_following') flash('Follow this account first.');
    else if (result === 'blocked') flash('This account is blocked.');
    // 'added' and 'already' are silent: the other person is never notified.
  };

  const onRemove = async (username: string) => {
    const ok = await removeCloseFriend(username);
    if (!ok) flash('Could not update Close Friends. Try again.');
    // Silent: the removed person is never notified.
  };

  const onDone = () => {
    setStoryAudienceDraft({
      type: 'close_friends',
      closeFriends,
      hiddenFrom: [],
      cameFrom: from === 'settings' ? 'Settings' : from === 'upload' ? 'StoryUpload' : 'StoryAudienceEveryone',
      nextPage: from === 'settings' ? 'Settings' : 'StoryViewer',
    });
    if (from === 'settings') {
      // Came from Settings: Done returns to the Settings page.
      if (router.canGoBack()) router.back();
      else router.replace('/settings' as never);
      return;
    }
    // Story flow: Done opens your live story (Close Friends ring + green star).
    router.replace({
      pathname: '/story/viewer',
      params: {
        audience: 'close_friends',
        ...(userSelectedPhoto ? { photoUri: userSelectedPhoto } : {}),
      },
    } as never);
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* Top bar: back < and Close Friends ★ */}
      <View style={styles.topBar}>
        <Pressable
          style={styles.backBtn}
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel="Back to Who Can See Your Story">
          <Ionicons name="chevron-back" size={30} color={BLACK} />
        </Pressable>
        <View style={styles.titleWrap} pointerEvents="none">
          <Text style={styles.topTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
            Close Friends
          </Text>
          <Ionicons name="star" size={24} color={GREEN} />
        </View>
        <View style={styles.backBtn} />
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        {/* Empty user photo placeholder; tap opens the phone gallery picker */}
        <Pressable
          style={styles.photoBox}
          onPress={() => void pickPhoto()}
          accessibilityRole="button"
          accessibilityLabel="Pick a photo from your gallery">
          {userSelectedPhoto ? (
            <Image source={{ uri: userSelectedPhoto }} style={styles.userPhoto} resizeMode="cover" />
          ) : (
            <View style={styles.emptyPhoto} pointerEvents="none">
              <Ionicons name="camera-outline" size={58} color={BOX_BORDER} />
              <Text style={styles.emptyText}>{'USER PHOTO WILL GO HERE\n- EMPTY'}</Text>
            </View>
          )}
        </Pressable>

        {/* Info box: Only close friends can see this story. */}
        <View style={styles.infoBox}>
          <View style={styles.infoIcon}>
            <Ionicons name="star" size={17} color={WHITE} />
          </View>
          <Text style={styles.infoText}>Only close friends can see this story.</Text>
        </View>

        {/* Search bar: stay on this page, filter the list by name */}
        <View style={styles.searchBar}>
          <Ionicons name="search" size={21} color={GRAY} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search"
            placeholderTextColor={GRAY}
            style={styles.searchInput}
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="Search people for Close Friends"
          />
        </View>

        {/* People: tap row = profile, Add = add silently, blue check = remove */}
        {visiblePeople.length === 0 ? (
          <Text style={styles.emptyList}>No people found.</Text>
        ) : (
          visiblePeople.map((username) => {
            const included = closeFriends.includes(username);
            return (
              <Pressable
                key={username}
                style={styles.personRow}
                onPress={() => router.push(`/profile/${encodeURIComponent(username)}` as never)}
                accessibilityRole="button"
                accessibilityLabel={`Open ${username}'s profile`}>
                <View style={styles.avatar} />
                <Text style={styles.personName} numberOfLines={1}>
                  {username}
                </Text>
                {included ? (
                  <Pressable
                    style={styles.checkCircle}
                    onPress={() => void onRemove(username)}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${username} from Close Friends`}>
                    <Ionicons name="checkmark" size={22} color={WHITE} />
                  </Pressable>
                ) : (
                  <Pressable
                    style={styles.addBtn}
                    onPress={() => void onAdd(username)}
                    accessibilityRole="button"
                    accessibilityLabel={`Add ${username} to Close Friends`}>
                    <Text style={styles.addText}>Add</Text>
                  </Pressable>
                )}
              </Pressable>
            );
          })
        )}
      </ScrollView>

      {/* Bottom: BLUE Done button */}
      <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
        <Pressable
          style={styles.doneBtn}
          onPress={onDone}
          accessibilityRole="button"
          accessibilityLabel="Done">
          <Text style={styles.doneText}>Done</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: WHITE,
  },
  topBar: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  backBtn: {
    width: 44,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  topTitle: {
    color: BLACK,
    fontSize: 25,
    fontFamily: fonts2026.sansBold,
  },
  content: {
    paddingHorizontal: 16,
    paddingBottom: 20,
  },
  photoBox: {
    marginTop: 6,
    height: 190,
    borderRadius: 16,
    backgroundColor: BOX_BG,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: BOX_BORDER,
    overflow: 'hidden',
  },
  userPhoto: {
    width: '100%',
    height: '100%',
  },
  emptyPhoto: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 16,
  },
  emptyText: {
    color: GRAY,
    fontSize: 17,
    lineHeight: 24,
    letterSpacing: 0.5,
    textAlign: 'center',
    fontFamily: fonts2026.sans,
  },
  infoBox: {
    marginTop: 14,
    minHeight: 54,
    borderRadius: 18,
    backgroundColor: INFO_BG,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  infoIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: GREEN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoText: {
    flex: 1,
    color: BLACK,
    fontSize: 16,
    fontFamily: fonts2026.sansMedium,
  },
  searchBar: {
    marginTop: 14,
    marginBottom: 6,
    height: 50,
    borderRadius: 16,
    backgroundColor: SEARCH_BG,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
  },
  searchInput: {
    flex: 1,
    color: BLACK,
    fontSize: 18,
    fontFamily: fonts2026.sans,
    paddingVertical: 0,
  },
  personRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 78,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: LINE,
  },
  avatar: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: AVATAR_GRAY,
  },
  personName: {
    flex: 1,
    color: BLACK,
    fontSize: 20,
    fontFamily: fonts2026.sansMedium,
  },
  addBtn: {
    minWidth: 74,
    height: 42,
    borderRadius: 14,
    backgroundColor: GREEN,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  addText: {
    color: WHITE,
    fontSize: 19,
    fontFamily: fonts2026.sansSemiBold,
  },
  checkCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyList: {
    color: GRAY,
    fontSize: 15,
    fontFamily: fonts2026.sans,
    textAlign: 'center',
    paddingVertical: 20,
  },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 10,
    backgroundColor: WHITE,
  },
  doneBtn: {
    height: 56,
    borderRadius: 16,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneText: {
    color: WHITE,
    fontSize: 20,
    fontFamily: fonts2026.sansBold,
  },
});
