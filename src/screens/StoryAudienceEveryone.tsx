/**
 * Esogram STORY — WHO CAN SEE YOUR STORY / EVERYONE Page (new design, MAIN).
 *
 *   ┌──────────────────────────────────┐
 *   │ <       Who Can See Your Story   │  white #FFFFFF, black title
 *   ├──────────────────────────────────┤
 *   │ ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐  │
 *   │ │           (camera)          │  │  EMPTY user photo placeholder:
 *   │ │  USER PHOTO WILL GO HERE    │  │  light gray, dashed border
 *   │ │          - EMPTY            │  │
 *   │ └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘  │
 *   │ (blue globe) Everyone       (✓)  │  Light BLUE #E0F2FE row, selected,
 *   │              Anyone on or off... │  BLUE #2196F3 check circle
 *   │ (green star) Close Friends    ○  │  Light GREEN #DCFCE7 circle,
 *   │              Only people on...   │  GREEN #22C55E star
 *   │ (red eye-off) Hide Story From ○  │  Light RED #FEE2E2 circle,
 *   │              People who won't... │  RED #EF4444 eye-off
 *   │ ┌──────────────────────────────┐ │
 *   │ │ (blue globe) Everyone can    │ │  Light BLUE #EFF6FF info box,
 *   │ │  see your story for 24 hours │ │  BLACK text
 *   │ └──────────────────────────────┘ │
 *   │ [   Done / Share to Everyone   ] │  BLUE #2196F3 pill, white text
 *   └──────────────────────────────────┘
 *
 * No photo is hardcoded. The box is empty unless the user's own photo URI is
 * passed from the Editor; then that photo shows in the box.
 *
 * Data saved on Done: storyAudience = { type: 'everyone', hiddenFrom: [] }.
 * Everyone posts with a NORMAL ring and no green star. Tapping Close Friends
 * opens the Close Friends list; tapping Hide Story From opens the hidden list.
 */
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSettingsStore } from '@/store/settingsStore';
import {
  peekStoryAudienceDraft,
  setStoryAudienceDraft,
  type StoryAudienceType,
} from '../navigation/storyAudienceDraft';
import { fonts2026 } from '../theme/fonts2026';

const WHITE = '#FFFFFF';
const BLACK = '#000000';
const GRAY = '#9CA3AF';
const BLUE = '#2196F3';
const GREEN = '#22C55E';
const RED = '#EF4444';
const EVERYONE_BG = '#E0F2FE';
const CLOSE_BG = '#DCFCE7';
const HIDE_BG = '#FEE2E2';
const INFO_BG = '#EFF6FF';
const SEARCH_BG = '#F3F4F6';
const AVATAR_GRAY = '#D1D5DB';
const ADD_BG = '#DCFCE7';
const ADD_TEXT = '#16A34A';
const EMPTY_RING = '#D1D5DB';
const LINE = '#E5E7EB';
const BOX_BG = '#F3F4F6';
const BOX_BORDER = '#D1D5DB';

export default function StoryAudienceEveryone() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ photoUri?: string; from?: string }>();
  const userSelectedPhoto =
    typeof params.photoUri === 'string' && params.photoUri ? params.photoUri : null;
  const fromShare = params.from === 'share';

  const closeFriends = useSettingsStore((state) => state.closeFriends);
  const hiddenFrom = useSettingsStore((state) => state.hideStoryFrom);

  const saved = peekStoryAudienceDraft();
  const [selected, setSelected] = useState<StoryAudienceType>(
    saved?.type === 'close_friends' ? 'close_friends' : 'everyone',
  );
  const hiddenCount = hiddenFrom.length;
  const hideSubtext = hiddenCount
    ? `${hiddenCount} ${hiddenCount === 1 ? "person won't" : "people won't"} be able to see your story`
    : "People who won't be able to see your story";

  const infoText =
    selected === 'close_friends'
      ? 'Only people on your Close Friends list can see your story for 24 hours'
      : 'Everyone can see your story for 24 hours';

  const leave = () => {
    if (fromShare) router.replace('/home' as never);
    else if (router.canGoBack()) router.back();
    else router.replace('/home' as never);
  };

  const onDone = () => {
    setStoryAudienceDraft({
      type: selected,
      closeFriends,
      hiddenFrom,
      cameFrom: fromShare ? 'StoryAudienceEveryone' : 'Settings',
      nextPage: fromShare ? 'StoryViewer' : 'Settings',
    });
    if (!fromShare) {
      // Came from Settings: Done returns to Settings.
      if (router.canGoBack()) router.back();
      else router.replace('/settings' as never);
      return;
    }
    // Story flow: Done opens your live story.
    router.replace({
      pathname: '/story/viewer',
      params: {
        audience: selected,
        ...(userSelectedPhoto ? { photoUri: userSelectedPhoto } : {}),
      },
    } as never);
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* Top bar: back < and Who Can See Your Story */}
      <View style={styles.topBar}>
        <Pressable
          style={styles.backBtn}
          onPress={leave}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={30} color={BLACK} />
        </Pressable>
        <Text style={styles.topTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
          Who Can See Your Story
        </Text>
        <View style={styles.backBtn} />
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        {/* Middle: empty user photo placeholder (or the user's own chosen photo) */}
        <View style={styles.photoBox}>
          {userSelectedPhoto ? (
            <Image source={{ uri: userSelectedPhoto }} style={styles.userPhoto} resizeMode="cover" />
          ) : (
            <View style={styles.emptyPhoto} pointerEvents="none">
              <Ionicons name="camera-outline" size={58} color={BOX_BORDER} />
              <Text style={styles.emptyText}>{'USER PHOTO WILL\nGO HERE - EMPTY'}</Text>
            </View>
          )}
        </View>

        {/* Rows: Everyone (selected) / Close Friends / Hide Story From */}
        <View style={styles.rows}>
          <Pressable
            style={[styles.row, selected === 'everyone' ? styles.everyoneRow : null]}
            onPress={() => setSelected('everyone')}
            accessibilityRole="radio"
            accessibilityState={{ selected: selected === 'everyone' }}
            accessibilityLabel="Everyone. Anyone on or off Instagram">
            <View style={[styles.iconCircle, { backgroundColor: BLUE }]}>
              <Ionicons name="earth" size={27} color={WHITE} />
            </View>
            <View style={styles.rowText}>
              <Text style={styles.rowTitle}>Everyone</Text>
              <Text style={styles.rowSub}>Anyone on or off Instagram</Text>
            </View>
            {selected === 'everyone' ? (
              <View style={styles.checkCircle}>
                <Ionicons name="checkmark" size={21} color={WHITE} />
              </View>
            ) : (
              <View style={styles.emptyCircle} />
            )}
          </Pressable>

          <Pressable
            style={[styles.row, selected === 'close_friends' ? styles.everyoneRow : null]}
            onPress={() => {
              // The Close Friends row opens the new Close Friends page.
              setSelected('close_friends');
              router.push({
                pathname: '/story/audience-close-friends',
                params: {
                  from: 'audience',
                  ...(userSelectedPhoto ? { photoUri: userSelectedPhoto } : {}),
                },
              } as never);
            }}
            accessibilityRole="radio"
            accessibilityState={{ selected: selected === 'close_friends' }}
            accessibilityLabel="Close Friends. Only people on your Close Friends list">
            <View style={[styles.iconCircle, { backgroundColor: CLOSE_BG }]}>
              <Ionicons name="star" size={27} color={GREEN} />
            </View>
            <View style={styles.rowText}>
              <Text style={styles.rowTitle}>Close Friends</Text>
              <Text style={styles.rowSub}>Only people on your Close Friends list</Text>
            </View>
            {selected === 'close_friends' ? (
              <View style={styles.checkCircle}>
                <Ionicons name="checkmark" size={21} color={WHITE} />
              </View>
            ) : (
              <View style={styles.emptyCircle} />
            )}
          </Pressable>

          <Pressable
            style={styles.row}
            onPress={() => {
              // The Hide Story From row opens the new Hide Story From page.
              router.push({
                pathname: '/story/hide-from',
                params: {
                  from: 'audience',
                  ...(userSelectedPhoto ? { photoUri: userSelectedPhoto } : {}),
                },
              } as never);
            }}
            accessibilityRole="button"
            accessibilityLabel={`Hide Story From. ${hideSubtext}`}>
            <View style={[styles.iconCircle, { backgroundColor: HIDE_BG }]}>
              <Ionicons name="eye-off" size={26} color={RED} />
            </View>
            <View style={styles.rowText}>
              <Text style={styles.rowTitle}>Hide Story From</Text>
              <Text style={styles.rowSub}>{hideSubtext}</Text>
            </View>
            {hiddenFrom.length > 0 ? (
              <View style={styles.checkCircle}>
                <Ionicons name="checkmark" size={21} color={WHITE} />
              </View>
            ) : (
              <View style={styles.emptyCircle} />
            )}
          </Pressable>
        </View>

        {/* Info box: Everyone can see your story for 24 hours */}
        <View style={styles.infoBox}>
          <View style={styles.infoIcon}>
            <Ionicons name="earth" size={24} color={WHITE} />
          </View>
          <Text style={styles.infoText}>{infoText}</Text>
        </View>
      </ScrollView>

      {/* Bottom: BLUE Done / Share button */}
      <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
        <Pressable
          style={styles.doneBtn}
          onPress={onDone}
          accessibilityRole="button"
          accessibilityLabel={
            selected === 'close_friends'
              ? 'Done, share to Close Friends'
              : 'Done, share to Everyone'
          }>
          <Text style={styles.doneTitle}>Done</Text>
          <Text style={styles.doneSub}>
            {selected === 'close_friends' ? 'Share to Close Friends' : 'Share to Everyone'}
          </Text>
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
  topTitle: {
    flex: 1,
    textAlign: 'center',
    color: BLACK,
    fontSize: 23,
    fontFamily: fonts2026.sansBold,
  },
  content: {
    paddingHorizontal: 16,
    paddingBottom: 20,
  },
  photoBox: {
    marginTop: 6,
    height: 230,
    borderRadius: 18,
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
    gap: 12,
    paddingHorizontal: 16,
  },
  emptyText: {
    color: GRAY,
    fontSize: 19,
    lineHeight: 26,
    letterSpacing: 0.6,
    textAlign: 'center',
    fontFamily: fonts2026.sans,
  },
  rows: {
    marginTop: 12,
    gap: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 16,
  },
  everyoneRow: {
    backgroundColor: EVERYONE_BG,
  },
  iconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: {
    flex: 1,
  },
  rowTitle: {
    color: BLACK,
    fontSize: 20,
    fontFamily: fonts2026.sansSemiBold,
  },
  rowSub: {
    color: GRAY,
    fontSize: 14,
    marginTop: 2,
    fontFamily: fonts2026.sans,
  },
  emptyCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1.5,
    borderColor: EMPTY_RING,
    backgroundColor: WHITE,
  },
  checkCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  section: {
    marginTop: 16,
  },
  sectionTitle: {
    color: BLACK,
    fontSize: 20,
    fontFamily: fonts2026.sansBold,
  },
  searchBar: {
    marginTop: 10,
    marginBottom: 6,
    height: 48,
    borderRadius: 12,
    backgroundColor: SEARCH_BG,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
  },
  searchInput: {
    flex: 1,
    color: BLACK,
    fontSize: 17,
    fontFamily: fonts2026.sans,
    paddingVertical: 0,
  },
  personRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 60,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: LINE,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: AVATAR_GRAY,
  },
  personName: {
    flex: 1,
    color: BLACK,
    fontSize: 17,
    fontFamily: fonts2026.sansMedium,
  },
  pillBtn: {
    minWidth: 62,
    height: 36,
    borderRadius: 8,
    backgroundColor: ADD_BG,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  pillText: {
    color: ADD_TEXT,
    fontSize: 16,
    fontFamily: fonts2026.sansSemiBold,
  },
  emptyList: {
    color: GRAY,
    fontSize: 15,
    fontFamily: fonts2026.sans,
    textAlign: 'center',
    paddingVertical: 18,
  },
  infoBox: {
    marginTop: 18,
    minHeight: 84,
    borderRadius: 16,
    backgroundColor: INFO_BG,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  infoIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoText: {
    flex: 1,
    color: BLACK,
    fontSize: 18,
    lineHeight: 24,
    fontFamily: fonts2026.sansMedium,
  },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 8,
    backgroundColor: WHITE,
  },
  doneBtn: {
    minHeight: 66,
    borderRadius: 33,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
  },
  doneTitle: {
    color: WHITE,
    fontSize: 20,
    fontFamily: fonts2026.sansBold,
  },
  doneSub: {
    color: WHITE,
    fontSize: 15,
    marginTop: 1,
    fontFamily: fonts2026.sansMedium,
  },
});
