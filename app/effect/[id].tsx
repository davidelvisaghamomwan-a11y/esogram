/**
 * Effect detail — /effect/:id
 *
 * Shows the effect header, the posts that used it, and a sticky CTA that opens
 * the camera with this effect pre-selected.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { loadSession } from '@/lib/session';
import {
  fetchEffectDetail,
  formatUses,
  toggleEffectSave,
  type EffectItem,
  type EffectPostPreview,
} from '@/src/lib/effects';

const GRID_GAP = 2;
const CTA_SPACE = 118;

export default function EffectDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [token, setToken] = useState<string | null>(null);
  const [effect, setEffect] = useState<EffectItem | null>(null);
  const [posts, setPosts] = useState<EffectPostPreview[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  const tileWidth = Math.max(0, Math.floor((width - GRID_GAP * 2) / 3));

  useEffect(() => {
    let active = true;
    loadSession()
      .then((value) => {
        if (active) setToken(value ?? '');
      })
      .catch(() => {
        if (active) setToken('');
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (token === null) return;
    if (!id) {
      setLoading(false);
      setNotFound(true);
      return;
    }
    let active = true;
    setLoading(true);
    setNotFound(false);
    fetchEffectDetail(id, 0, token)
      .then((detail) => {
        if (!active) return;
        setEffect(detail.effect);
        setPosts(detail.posts);
        setSaved(Boolean(detail.effect.is_saved));
      })
      .catch(() => {
        if (!active) return;
        setEffect(null);
        setPosts([]);
        setNotFound(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, token]);

  const onToggleSave = useCallback(async () => {
    if (!effect || saving) return;
    const previous = saved;
    const next = !previous;
    setSaved(next);
    setSaving(true);
    try {
      const result = await toggleEffectSave(effect.id, token ?? '');
      setSaved(result.saved);
    } catch {
      setSaved(previous);
    } finally {
      setSaving(false);
    }
  }, [effect, saved, saving, token]);

  const openPost = useCallback((postId: string) => {
    router.push(`/post/${postId}` as never);
  }, []);

  const openCameraWithEffect = useCallback(() => {
    if (!effect) return;
    router.push({ pathname: '/camera', params: { effectId: effect.id } } as never);
  }, [effect]);

  const goBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/explore' as never);
  }, []);

  const header = (
    <View style={[styles.header, { borderBottomColor: theme.border }]}>
      <Pressable onPress={goBack} style={styles.headerButton} accessibilityRole="button" accessibilityLabel="Back">
        <Ionicons name="chevron-back" size={26} color={theme.text} />
      </Pressable>
      <Text style={[styles.headerTitle, { color: theme.text }]} numberOfLines={1}>
        {effect?.name ?? 'Effect'}
      </Text>
      <View style={styles.headerButton} />
    </View>
  );

  if (loading) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        {header}
        <View style={styles.centerState}>
          <ActivityIndicator color={theme.accent} />
        </View>
      </SafeAreaView>
    );
  }

  if (notFound || !effect) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        {header}
        <View style={styles.centerState}>
          <Ionicons name="sparkles-outline" size={44} color={theme.textMuted} />
          <Text style={[styles.notFoundTitle, { color: theme.text }]}>Effect not found</Text>
          <Pressable
            onPress={goBack}
            style={[styles.backButton, { borderColor: theme.border }]}
            accessibilityRole="button"
            accessibilityLabel="Go back">
            <Text style={[styles.backButtonText, { color: theme.text }]}>Go back</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      {header}
      <FlatList
        data={posts}
        keyExtractor={(item) => item.id}
        numColumns={3}
        columnWrapperStyle={styles.gridRow}
        contentContainerStyle={{ paddingBottom: CTA_SPACE + insets.bottom }}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <View style={styles.effectHeader}>
            <View style={styles.effectInfoRow}>
              <Image
                source={effect.thumbnail_url ? { uri: effect.thumbnail_url } : undefined}
                style={[styles.thumbnail, { backgroundColor: theme.skeleton }]}
                contentFit="cover"
                transition={150}
                accessibilityLabel={`${effect.name} thumbnail`}
              />
              <View style={styles.effectText}>
                <Text style={[styles.effectName, { color: theme.text }]} numberOfLines={2}>
                  {effect.name}
                </Text>
                <Text style={[styles.creator, { color: theme.textMuted }]} numberOfLines={1}>
                  {`${effect.creator_handle} ›`}
                </Text>
                <Text style={[styles.uses, { color: theme.textMuted }]}>{formatUses(effect.uses_count)}</Text>
              </View>
              <Pressable
                onPress={() => void onToggleSave()}
                disabled={saving}
                style={[
                  styles.saveButton,
                  {
                    borderColor: saved ? theme.text : theme.border,
                    backgroundColor: saved ? theme.text : 'transparent',
                    opacity: saving ? 0.6 : 1,
                  },
                ]}
                accessibilityRole="button"
                accessibilityState={{ selected: saved, disabled: saving }}
                accessibilityLabel={saved ? 'Remove effect from saved' : 'Save effect'}>
                <Text style={[styles.saveText, { color: saved ? theme.background : theme.text }]}>
                  {saved ? 'Saved ✓' : 'Save'}
                </Text>
              </Pressable>
            </View>
          </View>
        }
        ListEmptyComponent={
          <View style={styles.emptyPosts}>
            <Text style={[styles.emptyText, { color: theme.textMuted }]}>No posts use this effect yet.</Text>
          </View>
        }
        renderItem={({ item }) => {
          const uri = item.thumbnail_url || item.media_url || '';
          return (
            <Pressable
              onPress={() => openPost(item.id)}
              style={[styles.tile, { width: tileWidth, backgroundColor: theme.skeleton }]}
              accessibilityRole="button"
              accessibilityLabel="Open post">
              <Image
                source={uri ? { uri } : undefined}
                style={styles.tileImage}
                contentFit="cover"
                transition={150}
              />
            </Pressable>
          );
        }}
      />
      <View
        style={[
          styles.ctaWrap,
          {
            paddingBottom: insets.bottom + 12,
            backgroundColor: theme.background,
            borderTopColor: theme.border,
          },
        ]}>
        <Pressable
          onPress={openCameraWithEffect}
          style={styles.cta}
          accessibilityRole="button"
          accessibilityLabel="Use this effect">
          <Text style={styles.ctaText}>Use this effect</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700' },
  centerState: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  notFoundTitle: { fontSize: 18, fontWeight: '700' },
  backButton: {
    minHeight: 48,
    paddingHorizontal: 20,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backButtonText: { fontSize: 14, fontWeight: '700' },
  effectHeader: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 14 },
  effectInfoRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  thumbnail: { width: 88, height: 88, borderRadius: 16 },
  effectText: { flex: 1, minWidth: 0, gap: 4 },
  effectName: { fontSize: 18, fontWeight: '800' },
  creator: { fontSize: 13, fontWeight: '600' },
  uses: { fontSize: 12 },
  saveButton: {
    minHeight: 40,
    minWidth: 78,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveText: { fontSize: 13, fontWeight: '700' },
  gridRow: { gap: GRID_GAP },
  tile: { aspectRatio: 0.75, overflow: 'hidden' },
  tileImage: { width: '100%', height: '100%' },
  emptyPosts: { paddingTop: 48, alignItems: 'center' },
  emptyText: { fontSize: 14 },
  ctaWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  cta: {
    minHeight: 52,
    borderRadius: 999,
    backgroundColor: '#FE2C55',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaText: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
});
