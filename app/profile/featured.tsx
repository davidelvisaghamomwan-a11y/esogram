/**
 * Edit featured — /profile/featured
 *
 * screens.md, "Edit Featured / Profile Banners": reorder or remove the banners
 * on the profile, and add the ones that are not there yet. The banners are
 * stored on this screen only while `SPEC_STUBS` is on; no account is linked.
 */
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader } from '@/components/ui/AppHeader';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Card';
import { BORDER, RADIUS, SPACE } from '@/lib/design';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';
import { goBack } from '@/utils/navigation';

type Banner = {
  id: string;
  title: string;
  subtitle: string;
  icon: 'logo-facebook' | 'logo-whatsapp' | 'person-circle-outline';
};

const AVAILABLE: Banner[] = [
  { id: 'fb-profile', title: 'Facebook profile', subtitle: 'Share your Facebook profile', icon: 'logo-facebook' },
  { id: 'fb-page', title: 'Facebook Page', subtitle: 'Marcella’s Kitchen Page', icon: 'logo-facebook' },
  { id: 'whatsapp', title: 'WhatsApp', subtitle: '+1 (917) 555-0182', icon: 'logo-whatsapp' },
];

export default function EditFeaturedScreen() {
  const theme = useTheme();
  const [featured, setFeatured] = useState<Banner[]>([AVAILABLE[0], AVAILABLE[2]]);
  const [notice, setNotice] = useState('');

  const has = (id: string) => featured.some((item) => item.id === id);

  const move = (index: number, delta: number) => {
    const next = index + delta;
    if (next < 0 || next >= featured.length) return;
    const copy = [...featured];
    [copy[index], copy[next]] = [copy[next], copy[index]];
    setFeatured(copy);
  };

  const remove = (id: string) => {
    const removed = featured.find((item) => item.id === id);
    setFeatured((current) => current.filter((item) => item.id !== id));
    if (removed) setNotice(`Removed ${removed.title}.`);
  };

  const add = (banner: Banner) => {
    setFeatured((current) => [...current, banner]);
    setNotice(`Added ${banner.title}.`);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['bottom']}>
      <AppHeader
        title="Edit featured"
        textAction={{ label: 'Done', onPress: () => goBack('/profile') }}
      />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.sectionRow}>
          <Text style={[type.overline, { color: theme.textMuted }]}>Featured</Text>
          <Badge label={String(featured.length)} />
        </View>

        {featured.length === 0 ? (
          <View
            style={[styles.empty, { borderColor: theme.border, backgroundColor: theme.surface }]}>
            <Ionicons name="albums-outline" size={34} color={theme.textMuted} />
            <Text style={[type.bodyStrong, { color: theme.text }]}>No featured content yet</Text>
            <Text style={[type.caption, { color: theme.textMuted, textAlign: 'center' }]}>
              Add links to your social accounts to let people connect with you.
            </Text>
          </View>
        ) : (
          featured.map((item, index) => (
            <View
              key={item.id}
              style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <View style={[styles.iconCircle, { backgroundColor: theme.surfaceAlt }]}>
                <Ionicons name={item.icon} size={20} color={theme.text} />
              </View>
              <View style={styles.body}>
                <Text style={[type.label, { color: theme.text }]} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={[type.caption, { color: theme.textMuted }]} numberOfLines={1}>
                  {item.subtitle}
                </Text>
              </View>
              <Pressable
                onPress={() => move(index, -1)}
                disabled={index === 0}
                accessibilityRole="button"
                accessibilityLabel={`Move ${item.title} up`}
                accessibilityState={{ disabled: index === 0 }}
                style={[styles.iconButton, { opacity: index === 0 ? 0.3 : 1 }]}>
                <Ionicons name="chevron-up" size={20} color={theme.textMuted} />
              </Pressable>
              <Pressable
                onPress={() => move(index, 1)}
                disabled={index === featured.length - 1}
                accessibilityRole="button"
                accessibilityLabel={`Move ${item.title} down`}
                accessibilityState={{ disabled: index === featured.length - 1 }}
                style={[
                  styles.iconButton,
                  { opacity: index === featured.length - 1 ? 0.3 : 1 },
                ]}>
                <Ionicons name="chevron-down" size={20} color={theme.textMuted} />
              </Pressable>
              <Pressable
                onPress={() => remove(item.id)}
                accessibilityRole="button"
                accessibilityLabel={`Remove ${item.title}`}
                style={styles.iconButton}>
                <Ionicons name="close" size={20} color={theme.danger} />
              </Pressable>
            </View>
          ))
        )}

        <Text style={[type.overline, { color: theme.textMuted, marginTop: SPACE.lg }]}>
          Add to profile
        </Text>
        {AVAILABLE.filter((item) => !has(item.id)).map((item) => (
          <View
            key={item.id}
            style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={[styles.iconCircle, { backgroundColor: theme.surfaceAlt }]}>
              <Ionicons name={item.icon} size={20} color={theme.text} />
            </View>
            <View style={styles.body}>
              <Text style={[type.label, { color: theme.text }]} numberOfLines={1}>
                {item.title}
              </Text>
              <Text style={[type.caption, { color: theme.textMuted }]} numberOfLines={1}>
                {item.subtitle}
              </Text>
            </View>
            <Button label="Add" size="sm" variant="secondary" onPress={() => add(item)} />
          </View>
        ))}

        {notice ? (
          <Text style={[type.caption, { color: theme.textMuted, textAlign: 'center' }]}>
            {notice}
          </Text>
        ) : null}
        <Text style={[type.caption, { color: theme.textMuted, textAlign: 'center' }]}>
          Stub: adding a banner does not link an account in this build.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: SPACE.lg, gap: SPACE.sm, paddingBottom: SPACE.xxl },
  sectionRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.md,
    padding: SPACE.md,
    borderRadius: RADIUS.md,
    borderWidth: BORDER.hairline,
    minHeight: 64,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flex: 1, gap: SPACE.xxs },
  iconButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
  },
  empty: {
    alignItems: 'center',
    gap: SPACE.sm,
    padding: SPACE.xl,
    borderRadius: RADIUS.lg,
    borderWidth: BORDER.hairline,
  },
});
