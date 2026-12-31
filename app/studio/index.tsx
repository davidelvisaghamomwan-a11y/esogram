import { useAndroidBackFallback } from '@/hooks/useAndroidBackFallback';
/**
 * AI Creator Studio home.
 *
 * A tool, not a feed: one card per tool, a purple "AI" badge, one line that
 * says what it does, and Try. Drafts and the AI host sit at the top so the
 * creator can pick up yesterday's work.
 */
import { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTheme, type ThemeColors } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useAiStudioStore } from '@/store/aiStudioStore';
import { useStaffStore } from '@/store/staffStore';
import { goBack } from '@/utils/navigation';

type Tool = {
  slug: string;
  title: string;
  detail: string;
  icon: keyof typeof Ionicons.glyphMap;
};

const TOOLS: Tool[] = [
  { slug: 'caption', title: 'Caption', detail: 'Three captions that sound like you', icon: 'text-outline' },
  { slug: 'hashtags', title: 'Hashtags', detail: 'Three tag sets for reach', icon: 'pricetags-outline' },
  { slug: 'reel-edit', title: 'Reel edit', detail: 'Cuts, music and pacing for a reel', icon: 'film-outline' },
  { slug: 'subtitles', title: 'Subtitles', detail: 'Short subtitle scripts for a clip', icon: 'chatbox-ellipses-outline' },
  { slug: 'thumbnail', title: 'Thumbnail', detail: 'A cover image for your post', icon: 'image-outline' },
  { slug: 'best-time', title: 'Best time', detail: 'When your audience is awake', icon: 'time-outline' },
];

function ToolCard({ tool, theme, onPress }: { tool: Tool; theme: ThemeColors; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${tool.title}. ${tool.detail}`}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: pressed ? theme.aiSurface : theme.surface,
          borderColor: theme.border,
        },
      ]}>
      <View style={styles.cardHead}>
        <View style={[styles.iconBubble, { backgroundColor: theme.aiSurface }]}>
          <Ionicons name={tool.icon} size={20} color={theme.ai} />
        </View>
        <View style={[styles.aiBadge, { backgroundColor: theme.ai }]}>
          <Text style={styles.aiBadgeText}>AI</Text>
        </View>
      </View>
      <Text style={[styles.cardTitle, { color: theme.text }]}>{tool.title}</Text>
      <Text style={[styles.cardDetail, { color: theme.textMuted }]} numberOfLines={2}>
        {tool.detail}
      </Text>
      <View style={[styles.tryButton, { backgroundColor: theme.ai }]}>
        <Text style={styles.tryText}>Try</Text>
      </View>
    </Pressable>
  );
}

export default function AiStudioScreen() {
  useAndroidBackFallback('/profile');
  const theme = useTheme();
  const router = useRouter();
  const { gutter, contentMax, safeBottom } = useLayout();
  const drafts = useAiStudioStore((store) => store.drafts);
  const loadDrafts = useAiStudioStore((store) => store.loadDrafts);
  const host = useAiStudioStore((store) => store.host);
  const loadHost = useAiStudioStore((store) => store.loadHost);
  const params = useLocalSearchParams<{ from?: string }>();
  const staffAccess = useStaffStore((store) => store.hasAccess);
  const checkStaff = useStaffStore((store) => store.check);

  useEffect(() => {
    loadDrafts();
    loadHost();
    void checkStaff();
  }, [loadDrafts, loadHost, checkStaff]);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={{ padding: gutter, paddingBottom: safeBottom + 40, width: '100%', maxWidth: contentMax, alignSelf: 'center' }}>
        <View style={styles.header}>
          <Pressable
            onPress={() => {
              if (params.from) {
                goBack('/home');
              } else if (router.canGoBack()) {
                router.back();
              } else {
                router.replace('/profile' as never);
              }
            }}
            accessibilityRole="button"
            accessibilityLabel="Go back"
            style={styles.back}>
            <Ionicons name="chevron-back" size={26} color={theme.text} />
          </Pressable>
          <View style={[styles.sparkle, { backgroundColor: theme.ai }]}>
            <Ionicons name="sparkles" size={18} color="#FFFFFF" />
          </View>
          <Text style={[styles.title, { color: theme.text }]}>AI Studio</Text>
        </View>
        <Text style={[styles.subtitle, { color: theme.textMuted }]}>
          Draft, edit and plan with AI. You stay in control: it suggests, you pick.
        </Text>

        <View style={styles.quickRow}>
          <Pressable
            onPress={() => router.push('/studio/drafts')}
            accessibilityRole="button"
            style={[styles.quick, { backgroundColor: theme.aiSurface, borderColor: theme.border }]}>
            <Ionicons name="documents-outline" size={18} color={theme.ai} />
            <Text style={[styles.quickText, { color: theme.text }]}>Drafts</Text>
            <Text style={[styles.quickCount, { color: theme.ai }]}>{drafts.length}</Text>
          </Pressable>
          <Pressable
            onPress={() => router.push('/studio/ai-host')}
            accessibilityRole="button"
            style={[styles.quick, { backgroundColor: theme.aiSurface, borderColor: theme.border }]}>
            <Ionicons name="mic-outline" size={18} color={theme.ai} />
            <Text style={[styles.quickText, { color: theme.text }]}>{host ? host.name : 'AI host'}</Text>
          </Pressable>
          <Pressable
            onPress={() => router.push('/ads/reward?reward=AI_GENERATION' as never)}
            accessibilityRole="button"
            style={[styles.quick, { backgroundColor: theme.aiSurface, borderColor: theme.border }]}>
            <Ionicons name="play-circle-outline" size={18} color={theme.ai} />
            <Text style={[styles.quickText, { color: theme.text }]}>Earn +1</Text>
          </Pressable>
        </View>

        {staffAccess === true ? (
          <Pressable
            onPress={() => router.push('/studio/characters')}
            accessibilityRole="button"
            style={[styles.postRow, { borderColor: theme.border }]}>
            <Ionicons name="people-outline" size={20} color={theme.ai} />
            <Text style={[styles.postText, { color: theme.text }]}>Characters</Text>
            <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
          </Pressable>
        ) : null}

        <Text style={[styles.section, { color: theme.text }]}>Tools</Text>
        <View style={styles.grid}>
          {TOOLS.map((tool) => (
            <View key={tool.slug} style={styles.gridItem}>
              <ToolCard tool={tool} theme={theme} onPress={() => router.push(`/studio/${tool.slug}`)} />
            </View>
          ))}
        </View>

        <Pressable
          onPress={() => router.push('/create/post')}
          accessibilityRole="button"
          style={[styles.postRow, { borderColor: theme.border }]}>
          <Ionicons name="add-circle-outline" size={20} color={theme.ai} />
          <Text style={[styles.postText, { color: theme.text }]}>Happy with a result? Post it</Text>
          <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48 },
  back: { width: 40, height: 48, alignItems: 'flex-start', justifyContent: 'center' },
  sparkle: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 20, fontWeight: '700' },
  subtitle: { fontSize: 13, lineHeight: 19, marginTop: 6, marginBottom: 16 },
  quickRow: { flexDirection: 'row', gap: 12 },
  quick: { flex: 1, borderWidth: StyleSheet.hairlineWidth, borderRadius: 14, padding: 12, gap: 6, minHeight: 56 },
  quickText: { fontSize: 14, fontWeight: '600' },
  quickCount: { position: 'absolute', right: 12, top: 12, fontSize: 13, fontWeight: '700' },
  section: { fontSize: 15, fontWeight: '700', marginTop: 24, marginBottom: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  gridItem: { width: '47.5%', flexGrow: 1 },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, padding: 16, gap: 6, minHeight: 168 },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  iconBubble: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  aiBadge: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  aiBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '700', letterSpacing: 0.5 },
  cardTitle: { fontSize: 15, fontWeight: '700', marginTop: 4 },
  cardDetail: { fontSize: 13, lineHeight: 18, flexGrow: 1 },
  tryButton: { height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  tryText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  postRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: StyleSheet.hairlineWidth, marginTop: 24, paddingTop: 16 },
  postText: { flex: 1, fontSize: 14, fontWeight: '600' },
});
