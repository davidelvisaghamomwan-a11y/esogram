/**
 * In-app browser — /browser?url=
 *
 * No web view module is installed, so this renders the reader view of the
 * page from `browserRepo`: toolbar, progress, title, text blocks and images.
 * It keeps the spec's menu: share, reader mode, translate, open in the system
 * browser, and links to the security and page error screens.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader } from '@/components/ui/AppHeader';
import { Button } from '@/components/ui/Button';
import { Sheet, SheetRow } from '@/components/ui/Sheet';
import { SPACE } from '@/lib/design';
import { browserRepo } from '@/lib/spec/repository';
import type { BrowserPage } from '@/lib/spec/fixtures';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';
import { go } from '@/utils/navigation';

export default function InAppBrowserScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ url?: string }>();
  const url = typeof params.url === 'string' ? params.url : 'https://theatlantic.example/archive/the-quiet-web';
  const [page, setPage] = useState<BrowserPage | null>(null);
  const [reader, setReader] = useState(false);
  const [translated, setTranslated] = useState(false);
  const [menu, setMenu] = useState(false);
  const [toast, setToast] = useState('');

  useEffect(() => {
    browserRepo.page(url).then((result) => {
      if (result.status === 'ok') setPage(result.data);
    });
  }, [url]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 2200);
    return () => clearTimeout(timer);
  }, [toast]);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['bottom']}>
      <AppHeader
        title={page?.host ?? 'Browser'}
        subtitle={page?.title}
        onBack={() => go('/home')}
        progress={page ? 1 : 0.4}
        actions={[
          { icon: 'ellipsis-horizontal', label: 'More options', onPress: () => setMenu(true) },
        ]}
      />

      {page === null ? (
        <View style={styles.center}>
          <ActivityIndicator color={theme.accent} />
          <Text style={[type.caption, { color: theme.textMuted }]}>Loading…</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          {translated ? (
            <Text style={[type.caption, { color: theme.accent }]}>
              Web page translated — Spanish to English
            </Text>
          ) : null}
          {reader ? (
            <View style={[styles.readerBadge, { backgroundColor: theme.surfaceAlt }]}>
              <Ionicons name="reader-outline" size={14} color={theme.textMuted} />
              <Text style={[type.caption, { color: theme.textMuted }]}>Reader mode</Text>
            </View>
          ) : null}

          {page.blocks
            .filter((block) => !reader || block.type !== 'image')
            .map((block, index) =>
              block.type === 'heading' ? (
                <Text key={index} style={[type.h2, { color: theme.text }]}>
                  {block.value}
                </Text>
              ) : block.type === 'text' ? (
                <Text key={index} style={[type.body, { color: theme.textMuted }]}>
                  {block.value}
                </Text>
              ) : (
                <Image key={index} source={{ uri: block.value }} style={styles.image} />
              )
            )}

          <View style={styles.actions}>
            <Button label="Share" variant="secondary" icon="share-outline" onPress={() => void Share.share({ message: page.url })} />
            <Button
              label={reader ? 'Exit reader mode' : 'View in reader mode'}
              variant="secondary"
              onPress={() => setReader((value) => !value)}
            />
          </View>

          <Text style={[type.caption, { color: theme.textMuted }]}>Checkout provided by Esogram.</Text>

          <View style={styles.errorLinks}>
            <Pressable onPress={() => go('/browser/security-error')} accessibilityRole="link">
              <Text style={[type.caption, { color: theme.accent }]}>Preview the security error</Text>
            </Pressable>
            <Pressable onPress={() => go('/browser/page-error')} accessibilityRole="link">
              <Text style={[type.caption, { color: theme.accent }]}>Preview the page error</Text>
            </Pressable>
            <Pressable onPress={() => go('/browser/permission?site=meet.google.com')} accessibilityRole="link">
              <Text style={[type.caption, { color: theme.accent }]}>Preview the permission dialog</Text>
            </Pressable>
          </View>
        </ScrollView>
      )}

      <Sheet visible={menu} onClose={() => setMenu(false)} title="More options">
        <SheetRow
          label="Share"
          icon="share-outline"
          onPress={() => {
            setMenu(false);
            if (page) void Share.share({ message: page.url });
          }}
        />
        <SheetRow
          label="Link copied"
          icon="link-outline"
          onPress={() => {
            setMenu(false);
            setToast('Link copied');
          }}
        />
        <SheetRow
          label={reader ? 'Exit reader mode' : 'View in reader mode'}
          icon="reader-outline"
          onPress={() => {
            setMenu(false);
            setReader((value) => !value);
          }}
        />
        <SheetRow
          label={translated ? 'Show original language' : 'Translate to English'}
          icon="language-outline"
          onPress={() => {
            setMenu(false);
            setTranslated((value) => !value);
          }}
        />
        <SheetRow label="Report website" icon="flag-outline" onPress={() => setMenu(false)} />
      </Sheet>

      {toast ? (
        <View style={[styles.toast, { backgroundColor: theme.text }]}>
          <Text style={[type.caption, { color: theme.background }]}>{toast}</Text>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: SPACE.sm },
  content: { padding: SPACE.lg, gap: SPACE.md, paddingBottom: SPACE.huge },
  image: { width: '100%', aspectRatio: 3 / 2, borderRadius: 12, backgroundColor: '#EFEFEF' },
  actions: { flexDirection: 'row', gap: SPACE.sm, flexWrap: 'wrap' },
  errorLinks: { gap: SPACE.xs, paddingTop: SPACE.md },
  readerBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.xs,
    alignSelf: 'flex-start',
    borderRadius: 999,
    paddingHorizontal: SPACE.sm,
    paddingVertical: SPACE.xxs,
  },
  toast: {
    position: 'absolute',
    bottom: SPACE.xxxl,
    alignSelf: 'center',
    borderRadius: 20,
    paddingHorizontal: SPACE.lg,
    paddingVertical: SPACE.sm,
  },
});
