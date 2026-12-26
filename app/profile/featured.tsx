import { EMPTY_ARRAY } from '@/lib/stableEmpty';
/**
 * Edit featured — /profile/featured
 *
 * screens.md, "Edit Featured / Profile Banners". The featured items are the
 * profile links the account already owns in `profileStore`: the visible links
 * sit on the profile, the hidden links wait under "Add to profile". Add,
 * remove, show and reorder all write to the same store that Edit profile and
 * the profile page read.
 */
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader } from '@/components/ui/AppHeader';
import { Button } from '@/components/ui/Button';
import { ListRow } from '@/components/ui/ListRow';
import { Sheet } from '@/components/ui/Sheet';
import { TextField } from '@/components/ui/TextField';
import { BORDER, RADIUS, SPACE } from '@/lib/design';
import { MAX_PROFILE_LINKS } from '@/lib/mockAccount';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';
import { useProfileStore } from '@/store/profileStore';
import { goBack } from '@/utils/navigation';

/** Adds the scheme when it is missing, then checks the shape of the URL. */
function normaliseUrl(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const full = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  return /^https?:\/\/[^\s/]+\.[^\s/]+/i.test(full) ? full : null;
}

function shortUrl(url: string): string {
  return url.replace(/^https?:\/\//, '');
}

export default function EditFeaturedScreen() {
  const theme = useTheme();
  const links = useProfileStore((state) => state.users[state.me]?.links ?? EMPTY_ARRAY);
  const addLink = useProfileStore((state) => state.addLink);
  const removeLink = useProfileStore((state) => state.removeLink);
  const toggleLinkVisible = useProfileStore((state) => state.toggleLinkVisible);
  const moveLink = useProfileStore((state) => state.moveLink);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [urlError, setUrlError] = useState('');
  const [notice, setNotice] = useState('');

  const featured = links.filter((link) => link.visible);
  const hidden = links.filter((link) => !link.visible);

  const openSheet = () => {
    setUrl('');
    setTitle('');
    setUrlError('');
    setSheetOpen(true);
  };

  const submit = () => {
    const full = normaliseUrl(url);
    if (!full) {
      setUrlError('Enter a valid URL');
      return;
    }
    if (links.length >= MAX_PROFILE_LINKS) {
      setUrlError(`You can add ${MAX_PROFILE_LINKS} links.`);
      return;
    }
    addLink(title.trim(), full);
    setSheetOpen(false);
    setNotice('Link added to your profile.');
  };

  const hide = (id: string, linkTitle: string) => {
    toggleLinkVisible(id);
    setNotice(`Removed ${linkTitle} from your profile.`);
  };

  const show = (id: string, linkTitle: string) => {
    toggleLinkVisible(id);
    setNotice(`Added ${linkTitle} to your profile.`);
  };

  const remove = (id: string, linkTitle: string) => {
    removeLink(id);
    setNotice(`Deleted ${linkTitle}.`);
  };

  const iconButton = (
    label: string,
    icon: keyof typeof Ionicons.glyphMap,
    onPress: () => void,
    options: { disabled?: boolean; color?: string } = {}
  ) => (
    <Pressable
      onPress={options.disabled ? undefined : onPress}
      disabled={options.disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(options.disabled) }}
      style={[styles.iconButton, { opacity: options.disabled ? 0.3 : 1 }]}>
      <Ionicons name={icon} size={20} color={options.color ?? theme.textMuted} />
    </Pressable>
  );

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['bottom']}>
      <AppHeader
        title="Edit featured"
        textAction={{ label: 'Done', onPress: () => goBack('/profile') }}
      />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.sectionRow}>
          <Text style={[type.overline, { color: theme.textMuted }]}>Featured</Text>
          <Text style={[type.caption, { color: theme.textMuted }]}>{featured.length}</Text>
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
          featured.map((link, index) => (
            <ListRow
              key={link.id}
              title={link.title}
              subtitle={shortUrl(link.url)}
              icon="link-outline"
              right={
                <View style={styles.rowActions}>
                  {iconButton(`Move ${link.title} up`, 'chevron-up', () => moveLink(link.id, -1), {
                    disabled: index === 0,
                  })}
                  {iconButton(
                    `Move ${link.title} down`,
                    'chevron-down',
                    () => moveLink(link.id, 1),
                    { disabled: index === featured.length - 1 }
                  )}
                  {iconButton(`Remove ${link.title} from your profile`, 'close', () =>
                    hide(link.id, link.title)
                  )}
                </View>
              }
            />
          ))
        )}

        <Text style={[type.overline, { color: theme.textMuted, marginTop: SPACE.lg }]}>
          Add to profile
        </Text>
        {hidden.length === 0 ? (
          <Text style={[type.caption, { color: theme.textMuted }]}>
            Every link is on your profile. Remove one above to hide it here.
          </Text>
        ) : (
          hidden.map((link) => (
            <ListRow
              key={link.id}
              title={link.title}
              subtitle={shortUrl(link.url)}
              icon="link-outline"
              right={
                <View style={styles.rowActions}>
                  <Button label="Add" size="sm" variant="secondary" onPress={() => show(link.id, link.title)} />
                  {iconButton(`Delete ${link.title}`, 'trash-outline', () =>
                    remove(link.id, link.title),
                    { color: theme.danger }
                  )}
                </View>
              }
            />
          ))
        )}

        <Button
          label="Add link"
          icon="add"
          variant="secondary"
          fullWidth
          disabled={links.length >= MAX_PROFILE_LINKS}
          onPress={openSheet}
        />
        {links.length >= MAX_PROFILE_LINKS ? (
          <Text style={[type.caption, { color: theme.textMuted, textAlign: 'center' }]}>
            You can add {MAX_PROFILE_LINKS} links.
          </Text>
        ) : null}

        {notice ? (
          <Text style={[type.caption, { color: theme.success, textAlign: 'center' }]}>
            {notice}
          </Text>
        ) : null}
      </ScrollView>

      <Sheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Add link"
        description="The link appears on your profile and in your featured list."
        footer={<Button label="Add link" fullWidth onPress={submit} />}>
        <View style={styles.sheetBody}>
          <TextField
            label="URL"
            placeholder="https://"
            value={url}
            onChangeText={(value) => {
              setUrl(value);
              if (urlError) setUrlError('');
            }}
            error={urlError}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            helper="Example: chefmarcella.com"
          />
          <TextField
            label="Link title"
            placeholder="My website"
            value={title}
            onChangeText={setTitle}
            helper="Optional. The URL is used when this is empty."
          />
        </View>
      </Sheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: SPACE.lg, gap: SPACE.sm, paddingBottom: SPACE.xxl },
  sectionRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm },
  rowActions: { flexDirection: 'row', alignItems: 'center', gap: SPACE.xxs },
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
  sheetBody: { gap: SPACE.md, paddingBottom: SPACE.sm },
});
