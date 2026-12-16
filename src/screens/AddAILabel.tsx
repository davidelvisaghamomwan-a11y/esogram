/**
 * Esogram POST — ADD AI LABEL Page (new Post flow, MAIN).
 *
 *   ┌──────────────────────────────────┐
 *   │ <       Add AI label       Done  │  white top bar
 *   ├──────────────────────────────────┤
 *   │          ( sparkles )            │
 *   │     Was this made with AI?       │
 *   │  ●  Yes, this was made with AI   │  includes "AI Info" badge
 *   │  ○  No, this was not made with AI│  "no label"
 *   │  Instagram requires you to label…│
 *   │  [          Save (blue)       ]  │
 *   └──────────────────────────────────┘
 *
 * No photos: text + icons only.
 *
 * Only ONE option can be selected; picking one clears the other. Save / Done
 * stores { isAI, label: 'AI Info' | null } in the PostFlow draft and returns to
 * Caption, which shows "AI Label - Yes" or "AI Label - No". Back without Save
 * cancels and saves nothing. When isAI is true the shared post carries the
 * "AI Info" label.
 */
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { peekPostDraft, setPostDraft, type AiLabelData } from '../navigation/PostFlow';
import { fonts2026 } from '../theme/fonts2026';

const WHITE = '#FFFFFF';
const TEXT = '#111111';
const MUTED = '#8E8E8E';
const BLUE = '#0095F6';
const CARD_BORDER = '#D9D9D9';

export default function AddAILabel() {
  const insets = useSafeAreaInsets();
  const saved = peekPostDraft().aiLabel;
  const [isAI, setIsAI] = useState<boolean>(saved ? saved.isAI : true);

  const onBack = useCallback(() => {
    // Cancel: nothing is saved.
    if (router.canGoBack()) router.back();
    else router.replace('/create/caption' as never);
  }, []);

  const onSave = useCallback(() => {
    const aiLabel: AiLabelData = { isAI, label: isAI ? 'AI Info' : null };
    setPostDraft({ aiLabel });
    if (router.canGoBack()) router.back();
    else router.replace('/create/caption' as never);
  }, [isAI]);

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* Top bar: Back, Add AI label, Done */}
      <View style={styles.topBar}>
        <Pressable
          style={styles.backBtn}
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel="Back without saving">
          <Ionicons name="chevron-back" size={30} color={TEXT} />
        </Pressable>
        <View style={styles.titleWrap}>
          <Text style={styles.title}>Add AI label</Text>
        </View>
        <Pressable
          style={styles.doneBtn}
          onPress={onSave}
          accessibilityRole="button"
          accessibilityLabel="Done, save AI label">
          <Text style={styles.doneText}>Done</Text>
        </Pressable>
      </View>

      <View style={styles.content}>
        {/* Sparkle circle + question */}
        <View style={styles.hero}>
          <View style={styles.sparkleCircle}>
            <Ionicons name="sparkles" size={56} color="#1B1F2A" />
          </View>
          <Text style={styles.heroText}>Was this made with AI?</Text>
        </View>

        {/* Option 1: Yes */}
        <Pressable
          style={[styles.optionCard, isAI ? styles.optionCardActive : null]}
          onPress={() => setIsAI(true)}
          accessibilityRole="radio"
          accessibilityState={{ selected: isAI }}
          accessibilityLabel="Yes, this was made with AI">
          <View style={[styles.radioOuter, isAI ? styles.radioOuterActive : null]}>
            {isAI ? <View style={styles.radioDot} /> : null}
          </View>
          <View style={styles.optionBody}>
            <Text style={styles.optionTitle}>Yes, this was made with AI</Text>
            <View style={styles.aiBadge}>
              <Ionicons name="sparkles" size={14} color={TEXT} />
              <Text style={styles.aiBadgeText}>AI Info</Text>
            </View>
          </View>
        </Pressable>

        {/* Option 2: No */}
        <Pressable
          style={[styles.optionCard, !isAI ? styles.optionCardActive : null]}
          onPress={() => setIsAI(false)}
          accessibilityRole="radio"
          accessibilityState={{ selected: !isAI }}
          accessibilityLabel="No, this was not made with AI">
          <View style={[styles.radioOuter, !isAI ? styles.radioOuterActive : null]}>
            {!isAI ? <View style={styles.radioDot} /> : null}
          </View>
          <View style={styles.optionBody}>
            <Text style={styles.optionTitle}>No, this was not made with AI</Text>
            <Text style={styles.optionSub}>no label</Text>
          </View>
        </Pressable>

        <Text style={styles.infoText}>
          Instagram requires you to label content made with AI. This helps people understand how
          your content was created.
        </Text>
      </View>

      {/* Bottom Save button */}
      <View style={[styles.bottomBar, { paddingBottom: insets.bottom + 12 }]}>
        <Pressable
          style={styles.saveButton}
          onPress={onSave}
          accessibilityRole="button"
          accessibilityLabel="Save AI label">
          <Text style={styles.saveButtonText}>Save</Text>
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
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E5E5E5',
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
    fontSize: 18,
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
    fontSize: 17,
    fontFamily: fonts2026.sansBold,
  },
  content: {
    flex: 1,
    paddingHorizontal: 16,
  },
  hero: {
    alignItems: 'center',
    paddingTop: 26,
    paddingBottom: 24,
    gap: 20,
  },
  sparkleCircle: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: '#F1F3F7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroText: {
    color: TEXT,
    fontSize: 25,
    fontFamily: fonts2026.sansBold,
    textAlign: 'center',
  },
  optionCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: CARD_BORDER,
    backgroundColor: WHITE,
    paddingHorizontal: 14,
    paddingVertical: 16,
    marginBottom: 14,
  },
  optionCardActive: {
    borderWidth: 2,
    borderColor: BLUE,
    backgroundColor: 'rgba(0, 149, 246, 0.04)',
    paddingHorizontal: 13,
    paddingVertical: 15,
  },
  radioOuter: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: CARD_BORDER,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  radioOuterActive: {
    borderColor: BLUE,
  },
  radioDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: BLUE,
  },
  optionBody: {
    flex: 1,
    gap: 8,
  },
  optionTitle: {
    color: TEXT,
    fontSize: 17,
    fontFamily: fonts2026.sans,
  },
  optionSub: {
    color: MUTED,
    fontSize: 15,
    fontFamily: fonts2026.sans,
  },
  aiBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 9,
    backgroundColor: '#F2F2F2',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#DADADA',
  },
  aiBadgeText: {
    color: TEXT,
    fontSize: 14,
    fontFamily: fonts2026.sansMedium,
  },
  infoText: {
    color: MUTED,
    fontSize: 16,
    lineHeight: 22,
    textAlign: 'center',
    marginTop: 10,
    paddingHorizontal: 4,
    fontFamily: fonts2026.sans,
  },
  bottomBar: {
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  saveButton: {
    height: 54,
    borderRadius: 12,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveButtonText: {
    color: WHITE,
    fontSize: 17,
    fontFamily: fonts2026.sansSemiBold,
  },
});
