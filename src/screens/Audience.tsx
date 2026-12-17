/**
 * Esogram POST — AUDIENCE Page (new Post flow, MAIN).
 *
 *   ┌──────────────────────────────────┐
 *   │ <        Audience         Done   │  white top bar
 *   ├──────────────────────────────────┤
 *   │ (globe)  Everyone            ●   │  selected blue, default
 *   │          Anyone can see this post│
 *   │ (star)   Close Friends       ○   │  green star in light green circle
 *   │          Only your close friends │
 *   │ (lock)   Only Me             ○   │
 *   │          Only you can see this post│
 *   │   Choose who can see your post.  │
 *   └──────────────────────────────────┘
 *
 * No photos: icons only.
 *
 * Only ONE option can be selected. Done saves the choice to the PostFlow draft
 * and returns to Caption, which shows "Audience" with Everyone / Close Friends
 * / Only Me. Back without Done cancels and keeps the old audience.
 */
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { peekPostDraft, setPostDraft, type AudienceChoice } from '../navigation/PostFlow';
import { useCreateStore } from '../../store/createStore';
import { fonts2026 } from '../theme/fonts2026';

const WHITE = '#FFFFFF';
const TEXT = '#111111';
const MUTED = '#8E8E8E';
const BLUE = '#0095F6';
const LINE = '#E5E5E5';

const OPTIONS: {
  key: AudienceChoice;
  title: string;
  subtitle: string;
  icon: keyof typeof Ionicons.glyphMap;
  circle: string;
  iconColor: string;
}[] = [
  {
    key: 'everyone',
    title: 'Everyone',
    subtitle: 'Anyone can see this post',
    icon: 'globe-outline',
    circle: '#F2F2F2',
    iconColor: TEXT,
  },
  {
    key: 'close_friends',
    title: 'Close Friends',
    subtitle: 'Only your close friends',
    icon: 'star',
    circle: '#E9F8EA',
    iconColor: '#34C759',
  },
  {
    key: 'only_me',
    title: 'Only Me',
    subtitle: 'Only you can see this post',
    icon: 'lock-closed',
    circle: '#F2F2F2',
    iconColor: TEXT,
  },
];

export default function Audience() {
  const insets = useSafeAreaInsets();
  const setStoreAudience = useCreateStore((state) => state.setAudience);
  const [selected, setSelected] = useState<AudienceChoice>(() => peekPostDraft().audience ?? 'everyone');

  const onBack = useCallback(() => {
    // Cancel: keep the old audience.
    if (router.canGoBack()) router.back();
    else router.replace('/create/caption' as never);
  }, []);

  const onDone = useCallback(() => {
    setPostDraft({ audience: selected });
    // Keep the shared createStore audience in step where the app supports it.
    if (selected === 'everyone') setStoreAudience('Everyone');
    else if (selected === 'close_friends') setStoreAudience('Close friends');
    if (router.canGoBack()) router.back();
    else router.replace('/create/caption' as never);
  }, [selected, setStoreAudience]);

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* Top bar: Back, Audience, Done */}
      <View style={styles.topBar}>
        <Pressable
          style={styles.backBtn}
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel="Back without saving">
          <Ionicons name="chevron-back" size={30} color={TEXT} />
        </Pressable>
        <View style={styles.titleWrap}>
          <Text style={styles.title}>Audience</Text>
        </View>
        <Pressable
          style={styles.doneBtn}
          onPress={onDone}
          accessibilityRole="button"
          accessibilityLabel="Done, save audience">
          <Text style={styles.doneText}>Done</Text>
        </Pressable>
      </View>

      <View style={styles.list}>
        {OPTIONS.map((option) => {
          const active = selected === option.key;
          return (
            <Pressable
              key={option.key}
              style={styles.row}
              onPress={() => setSelected(option.key)}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${option.title}. ${option.subtitle}`}>
              <View style={[styles.iconCircle, { backgroundColor: option.circle }]}>
                <Ionicons name={option.icon} size={26} color={option.iconColor} />
              </View>
              <View style={styles.rowText}>
                <Text style={styles.rowTitle}>{option.title}</Text>
                <Text style={styles.rowSub}>{option.subtitle}</Text>
              </View>
              <View style={[styles.radioOuter, active ? styles.radioOuterActive : null]}>
                {active ? <View style={styles.radioDot} /> : null}
              </View>
            </Pressable>
          );
        })}
      </View>

      <Text style={[styles.hint, { paddingBottom: insets.bottom + 14 }]}>
        Choose who can see your post.
      </Text>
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
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: LINE,
  },
  backBtn: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    color: TEXT,
    fontSize: 19,
    fontFamily: fonts2026.sansBold,
  },
  doneBtn: {
    minWidth: 64,
    height: 48,
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  doneText: {
    color: BLUE,
    fontSize: 18,
    fontFamily: fonts2026.sansBold,
  },
  list: {
    paddingTop: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 84,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: LINE,
  },
  iconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: {
    flex: 1,
  },
  rowTitle: {
    color: TEXT,
    fontSize: 19,
    fontFamily: fonts2026.sansMedium,
  },
  rowSub: {
    color: MUTED,
    fontSize: 15,
    marginTop: 2,
    fontFamily: fonts2026.sans,
  },
  radioOuter: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: '#D0D0D0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOuterActive: {
    borderColor: BLUE,
    backgroundColor: BLUE,
  },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: WHITE,
  },
  hint: {
    marginTop: 'auto',
    color: '#9A9A9A',
    fontSize: 15,
    textAlign: 'center',
    paddingHorizontal: 24,
    paddingTop: 12,
    fontFamily: fonts2026.sans,
  },
});
