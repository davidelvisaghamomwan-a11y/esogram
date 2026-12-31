/**
 * Development-only advertising layout preview.
 *
 * This screen uses no ad SDK, network request, impression tracking or reward
 * endpoint. It is intentionally isolated so it can be deleted after review.
 */
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLayout } from '@/lib/layout';
import { useTheme } from '@/lib/theme';
import { goBack } from '@/utils/navigation';

type PreviewTab = 'home' | 'reels' | 'rewarded';

const AD_PREVIEW_ENABLED =
  __DEV__ || process.env.EXPO_PUBLIC_ENABLE_AD_PREVIEW === 'true';

const TABS: { key: PreviewTab; label: string }[] = [
  { key: 'home', label: 'Home feed' },
  { key: 'reels', label: 'Reels' },
  { key: 'rewarded', label: 'Rewarded' },
];

export default function AdPlacementPreviewScreen() {
  const theme = useTheme();
  const layout = useLayout();
  const [tab, setTab] = useState<PreviewTab>('home');

  // Available in development and explicitly opted-in preview APKs only.
  if (!AD_PREVIEW_ENABLED) return null;

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { paddingHorizontal: layout.gutter, borderColor: theme.border }]}>
        <Pressable onPress={() => goBack('/ads')} style={styles.back} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={25} color={theme.text} />
        </Pressable>
        <View style={styles.headerCopy}>
          <Text style={[styles.title, { color: theme.text }]}>Advertising preview</Text>
          <Text style={[styles.subtitle, { color: theme.textMuted }]}>{__DEV__ ? 'Temporary · development only' : 'Temporary · test build'}</Text>
        </View>
        <View style={styles.back} />
      </View>

      <View style={[styles.notice, { backgroundColor: theme.warningSoft, marginHorizontal: layout.gutter }]}>
        <Ionicons name="eye-outline" size={17} color={theme.warning} />
        <Text style={[styles.noticeText, { color: theme.warning }]}>
          Preview only. No real adverts load, no impressions are sent and no credits are awarded.
        </Text>
      </View>

      <View style={[styles.tabs, { borderColor: theme.border, marginHorizontal: layout.gutter }]}>
        {TABS.map((item) => {
          const selected = tab === item.key;
          return (
            <Pressable
              key={item.key}
              onPress={() => setTab(item.key)}
              style={[styles.tab, selected && { backgroundColor: theme.accentSoft }]}
              accessibilityRole="tab"
              accessibilityState={{ selected }}>
              <Text style={[styles.tabText, { color: selected ? theme.accent : theme.textMuted }]}>
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <ScrollView contentContainerStyle={[styles.content, { paddingHorizontal: layout.gutter }]}>
        {tab === 'home' ? <HomePreview /> : null}
        {tab === 'reels' ? <ReelsPreview /> : null}
        {tab === 'rewarded' ? <RewardedPreview /> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function HomePreview() {
  const theme = useTheme();
  return (
    <View style={[styles.feedCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={styles.postHeader}>
        <View style={[styles.avatar, { backgroundColor: theme.surfaceAlt }]}>
          <Ionicons name="storefront-outline" size={20} color={theme.textMuted} />
        </View>
        <View style={styles.grow}>
          <Text style={[styles.strong, { color: theme.text }]}>Advertiser name</Text>
          <Text style={[styles.small, { color: theme.textMuted }]}>Sponsored</Text>
        </View>
        <Ionicons name="ellipsis-horizontal" size={22} color={theme.text} />
      </View>
      <View style={[styles.feedMedia, { backgroundColor: theme.mediaBackground }]}>
        <Ionicons name="image-outline" size={42} color={theme.overlayText} />
        <Text style={[styles.mediaHint, { color: theme.overlayText }]}>Sponsored image or video</Text>
      </View>
      <View style={[styles.cta, { backgroundColor: theme.accent }]}>
        <Text style={[styles.ctaText, { color: theme.onAccent }]}>Learn more</Text>
        <Ionicons name="arrow-forward" size={17} color={theme.onAccent} />
      </View>
      <View style={styles.actionRow}>
        <Ionicons name="heart-outline" size={23} color={theme.text} />
        <Ionicons name="chatbubble-outline" size={22} color={theme.text} />
        <Ionicons name="paper-plane-outline" size={22} color={theme.text} />
        <View style={styles.grow} />
        <Ionicons name="bookmark-outline" size={22} color={theme.text} />
      </View>
      <Text style={[styles.bodyCopy, { color: theme.text }]}>
        <Text style={styles.strong}>Advertiser name </Text>
        Your sponsored message appears here.
      </Text>
    </View>
  );
}

function ReelsPreview() {
  const theme = useTheme();
  return (
    <View style={[styles.reelCanvas, { backgroundColor: theme.mediaBackground }]}>
      <View style={[styles.sponsoredPill, { backgroundColor: theme.overlaySurface }]}>
        <Text style={[styles.sponsoredText, { color: theme.overlayText }]}>Sponsored</Text>
      </View>
      <View style={styles.reelCenter}>
        <Ionicons name="play-circle-outline" size={58} color={theme.overlayText} />
        <Text style={[styles.mediaHint, { color: theme.overlayText }]}>Sponsored vertical video</Text>
        <Text style={[styles.reelSub, { color: theme.overlayMuted }]}>A separate page between organic Reels</Text>
      </View>
      <View style={styles.reelFooter}>
        <View style={styles.reelIdentity}>
          <View style={[styles.reelAvatar, { backgroundColor: theme.surfaceAlt }]}>
            <Ionicons name="storefront-outline" size={18} color={theme.overlayText} />
          </View>
          <Text style={[styles.reelName, { color: theme.overlayText }]}>Advertiser name</Text>
        </View>
        <Text style={[styles.reelDescription, { color: theme.overlayText }]}>Your short video advert message appears here.</Text>
        <View style={[styles.reelCta, { backgroundColor: theme.surface }]}>
          <Text style={[styles.reelCtaText, { color: theme.text }]}>Learn more</Text>
          <Ionicons name="chevron-forward" size={17} color={theme.text} />
        </View>
      </View>
      <View style={styles.reelRail}>
        <Ionicons name="heart-outline" size={25} color={theme.overlayText} />
        <Ionicons name="chatbubble-outline" size={24} color={theme.overlayText} />
        <Ionicons name="paper-plane-outline" size={24} color={theme.overlayText} />
        <Ionicons name="ellipsis-horizontal" size={24} color={theme.overlayText} />
      </View>
    </View>
  );
}

function RewardedPreview() {
  const theme = useTheme();
  return (
    <View style={[styles.rewardCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={[styles.rewardStage, { backgroundColor: theme.mediaBackground }]}>
        <Ionicons name="play-circle-outline" size={58} color={theme.overlayText} />
        <Text style={[styles.rewardStageTitle, { color: theme.overlayText }]}>Optional rewarded video</Text>
        <Text style={[styles.rewardStageBody, { color: theme.overlayMuted }]}>The user chooses to watch the full advert.</Text>
      </View>
      <View style={styles.rewardDetails}>
        <View style={[styles.rewardIcon, { backgroundColor: theme.aiSurface }]}>
          <Ionicons name="sparkles" size={23} color={theme.ai} />
        </View>
        <View style={styles.grow}>
          <Text style={[styles.strong, { color: theme.text }]}>AI Studio credit</Text>
          <Text style={[styles.small, { color: theme.textMuted }]}>Example reward: +1 generation</Text>
        </View>
      </View>
      <View style={[styles.disabledButton, { backgroundColor: theme.surfaceAlt }]}>
        <Text style={[styles.disabledButtonText, { color: theme.textMuted }]}>Preview only · reward disabled</Text>
      </View>
      <Text style={[styles.small, { color: theme.textMuted, lineHeight: 18 }]}>
        In production, the ad network confirms completion and the Worker validates and grants the reward.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { minHeight: 58, flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerCopy: { flex: 1, alignItems: 'center' },
  title: { fontSize: 16, fontWeight: '800' },
  subtitle: { fontSize: 11, marginTop: 2 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 11, borderRadius: 10, marginTop: 12 },
  noticeText: { flex: 1, fontSize: 11, lineHeight: 16, fontWeight: '600' },
  tabs: { flexDirection: 'row', padding: 4, borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, marginTop: 12 },
  tab: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 9, paddingHorizontal: 4 },
  tabText: { fontSize: 11, fontWeight: '700' },
  content: { paddingTop: 16, paddingBottom: 32 },
  feedCard: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, overflow: 'hidden' },
  postHeader: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12 },
  avatar: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  grow: { flex: 1 },
  strong: { fontSize: 13, fontWeight: '800' },
  small: { fontSize: 11, marginTop: 3 },
  feedMedia: { width: '100%', aspectRatio: 4 / 5, alignItems: 'center', justifyContent: 'center', gap: 8 },
  mediaHint: { fontSize: 12, fontWeight: '700' },
  cta: { minHeight: 46, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  ctaText: { fontSize: 13, fontWeight: '800' },
  actionRow: { minHeight: 48, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 16 },
  bodyCopy: { fontSize: 12, lineHeight: 18, paddingHorizontal: 12, paddingBottom: 14 },
  reelCanvas: { minHeight: 590, borderRadius: 14, overflow: 'hidden', justifyContent: 'space-between', padding: 16 },
  sponsoredPill: { alignSelf: 'flex-start', marginTop: 4, borderRadius: 5, paddingHorizontal: 9, paddingVertical: 5 },
  sponsoredText: { fontSize: 11, fontWeight: '800' },
  reelCenter: { alignItems: 'center', justifyContent: 'center', gap: 8, flex: 1 },
  reelSub: { fontSize: 11, textAlign: 'center' },
  reelFooter: { paddingRight: 58, gap: 8 },
  reelIdentity: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  reelAvatar: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  reelName: { fontSize: 13, fontWeight: '800' },
  reelDescription: { fontSize: 12, lineHeight: 17 },
  reelCta: { minHeight: 42, borderRadius: 8, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  reelCtaText: { fontSize: 12, fontWeight: '800' },
  reelRail: { position: 'absolute', right: 12, bottom: 112, alignItems: 'center', gap: 22 },
  rewardCard: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 14, padding: 12, gap: 14 },
  rewardStage: { minHeight: 260, borderRadius: 10, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 20 },
  rewardStageTitle: { fontSize: 16, fontWeight: '800' },
  rewardStageBody: { fontSize: 12, textAlign: 'center' },
  rewardDetails: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rewardIcon: { width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  disabledButton: { minHeight: 46, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  disabledButtonText: { fontSize: 12, fontWeight: '800' },
});
