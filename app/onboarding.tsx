/**
 * /onboarding — the first-run flow for a new Esogram account.
 *
 * Step 1: pick at least 3 interest categories with photo tiles, or Skip.
 * Step 2: optional follow suggestions from selected interests, local/language
 * popularity and mutual follows. Contacts permission is optional.
 * Location comes from coarse country/city (profile or IP), never exact GPS.
 */
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  ImageBackground,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLanguage } from '@/lib/i18n';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { type } from '@/lib/typography';
import { INTEREST_CATEGORIES, interestLabel } from '@/lib/interestCategories';
import {
  fetchOnboarding,
  saveOnboardingPreferences,
  type OnboardingCreator,
} from '@/lib/rankingApi';
import { followRemote } from '@/lib/followApi';
import { useProfileStore } from '@/store/profileStore';
import { usePrivateStore } from '@/store/privateStore';

type Step = 'interests' | 'people';

export default function OnboardingScreen() {
  const theme = useTheme();
  const { gutter, width } = useLayout();
  const { language } = useLanguage();

  const [step, setStep] = useState<Step>('interests');
  const [selected, setSelected] = useState<string[]>([]);
  const [creators, setCreators] = useState<OnboardingCreator[]>([]);
  const [followed, setFollowed] = useState<Record<string, boolean>>({});
  const [requested, setRequested] = useState<Record<string, boolean>>({});
  const [following, setFollowing] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const tileWidth = useMemo(() => Math.max(140, Math.floor((Math.min(width, 720) - gutter * 2 - 12) / 2)), [gutter, width]);

  useEffect(() => {
    if (step !== 'people') return;
    let alive = true;
    setLoading(true);
    void fetchOnboarding(selected)
      .then((state) => {
        if (!alive) return;
        setCreators(state.creators.slice(0, 12));
      })
      .catch(() => {
        if (alive) setCreators([]);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => { alive = false; };
  }, [step, selected]);

  const toggle = (key: string) => {
    setError('');
    setSelected((current) => (
      current.includes(key) ? current.filter((item) => item !== key) : [...current, key]
    ));
  };

  const skipAll = async () => {
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      await saveOnboardingPreferences({ skipped: true, language: language.code });
    } catch {
      // Offline or older Worker: the user can still enter the app.
    } finally {
      setSaving(false);
      router.replace('/home' as never);
    }
  };

  const continueWithInterests = async () => {
    if (saving) return;
    if (selected.length < 3) {
      setError('Pick at least 3 interests, or tap Skip.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await saveOnboardingPreferences({ interests: selected, language: language.code });
      setStep('people');
    } catch {
      setError('Could not save your interests. Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  };

  const follow = async (creator: OnboardingCreator) => {
    const username = creator.username;
    if (!username || followed[username] || requested[username] || following[username]) return;
    setError('');
    setFollowing((current) => ({ ...current, [username]: true }));
    try {
      const result = await followRemote(username);
      if (!result.ok) throw new Error('follow_failed');
      if (result.requested) {
        setRequested((current) => ({ ...current, [username]: true }));
        usePrivateStore.getState().recordRequested(username);
      } else {
        setFollowed((current) => ({ ...current, [username]: true }));
        // A follow tap is the only way this screen follows someone. Keep the
        // shared profile store in step, so the account shows as Following in
        // the feed, profile and Follow lists after leaving onboarding.
        const profile = useProfileStore.getState();
        const viewer = profile.me;
        if (viewer) {
          const known = profile.users[username];
          const users = known ? profile.users : {
            ...profile.users,
            [username]: {
              id: creator.id || username,
              username,
              displayName: creator.name || username,
              avatar: creator.avatarUrl || '',
              bio: '',
              website: null,
              pronouns: '',
              gender: '',
              isPrivate: false,
              isVerified: Boolean(creator.isVerified),
              links: [],
            },
          };
          const current = profile.following[viewer] ?? [];
          useProfileStore.setState({
            users,
            following: current.includes(username)
              ? profile.following
              : { ...profile.following, [viewer]: [...current, username] },
          });
        }
      }
    } catch {
      setError(`Could not follow @${username}. Check your connection and try again.`);
    } finally {
      setFollowing((current) => {
        const next = { ...current };
        delete next[username];
        return next;
      });
    }
  };

  if (step === 'people') {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top', 'bottom']}>
        <View style={[styles.header, { paddingHorizontal: gutter }]}>
          <Text style={[type.h1, { color: theme.text }]}>People to follow</Text>
          <Pressable
            onPress={() => router.replace('/home' as never)}
            accessibilityRole="button"
            accessibilityLabel="Skip follow suggestions"
            hitSlop={10}>
            <Text style={[type.bodyStrong, { color: theme.accent }]}>Skip</Text>
          </Pressable>
        </View>
        <Text style={[styles.intro, { color: theme.textMuted, paddingHorizontal: gutter }]}>
          Based on your interests and popular creators in your country and language. Follow a few or skip.
        </Text>
        {error ? <Text style={[type.caption, { color: theme.danger, paddingHorizontal: gutter, paddingBottom: 8 }]}>{error}</Text> : null}
        <ScrollView contentContainerStyle={{ paddingHorizontal: gutter, paddingBottom: 32 }}>
          {loading ? (
            <View style={styles.loading}><ActivityIndicator color={theme.accent} /></View>
          ) : creators.length === 0 ? (
            <Text style={[type.body, { color: theme.textMuted, paddingVertical: 20 }]}>No suggestions right now. You can find people in Explore.</Text>
          ) : (
            creators.map((creator) => {
              const isFollowed = Boolean(followed[creator.username]);
              const isRequested = Boolean(requested[creator.username]);
              const isSending = Boolean(following[creator.username]);
              return (
                <View key={creator.id || creator.username} style={[styles.personRow, { borderBottomColor: theme.border }]}>
                  <Image source={{ uri: creator.avatarUrl || undefined }} style={[styles.avatar, { backgroundColor: theme.surface }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={[type.bodyStrong, { color: theme.text }]} numberOfLines={1}>{creator.name || creator.username}</Text>
                    <Text style={[type.caption, { color: theme.textMuted }]} numberOfLines={1}>@{creator.username}</Text>
                    {creator.reasonOverride ? <Text style={[type.caption, { color: theme.textMuted }]} numberOfLines={1}>{creator.reasonOverride}</Text> : null}
                  </View>
                  <Pressable
                    onPress={() => void follow(creator)}
                    disabled={isFollowed || isRequested || isSending}
                    accessibilityRole="button"
                    accessibilityLabel={isFollowed ? `Following ${creator.username}` : isRequested ? `Requested ${creator.username}` : `Follow ${creator.username}`}
                    style={[styles.followButton, { backgroundColor: isFollowed || isRequested ? theme.surface : theme.accent, borderColor: theme.border, opacity: isSending ? 0.7 : 1 }]}>
                    <Text style={[type.bodyStrong, { color: isFollowed || isRequested ? theme.text : theme.background }]}>{isRequested ? 'Requested' : isFollowed ? 'Following' : isSending ? 'Following…' : 'Follow'}</Text>
                  </Pressable>
                </View>
              );
            })
          )}

          <View style={[styles.contactsCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Ionicons name="people-outline" size={22} color={theme.text} />
            <View style={{ flex: 1 }}>
              <Text style={[type.bodyStrong, { color: theme.text }]}>Find friends from contacts</Text>
              <Text style={[type.caption, { color: theme.textMuted }]}>Optional. You can continue without contacts.</Text>
            </View>
            <Pressable
              onPress={() => router.push('/follow/invite' as never)}
              accessibilityRole="button"
              accessibilityLabel="Find friends from contacts, optional"
              style={[styles.smallButton, { borderColor: theme.border }]}>
              <Text style={[type.caption, { color: theme.text }]}>Allow</Text>
            </Pressable>
          </View>

          <Pressable
            onPress={() => router.replace('/home' as never)}
            accessibilityRole="button"
            accessibilityLabel="Done, go to feed"
            style={[styles.primary, { backgroundColor: theme.accent }]}>
            <Text style={[type.bodyStrong, { color: theme.background }]}>Done</Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top', 'bottom']}>
      <View style={[styles.header, { paddingHorizontal: gutter }]}>
        <Text style={[type.h1, { color: theme.text }]}>Pick your interests</Text>
        <Pressable
          onPress={() => void skipAll()}
          disabled={saving}
          accessibilityRole="button"
          accessibilityLabel="Skip interests"
          hitSlop={10}>
          <Text style={[type.bodyStrong, { color: theme.accent }]}>Skip</Text>
        </Pressable>
      </View>
      <Text style={[styles.intro, { color: theme.textMuted, paddingHorizontal: gutter }]}>
        Choose at least 3. Your first Feed, Reels and Explore use these topics. You can edit them later in Settings.
      </Text>
      <ScrollView contentContainerStyle={[styles.grid, { paddingHorizontal: gutter }]}>
        {INTEREST_CATEGORIES.map((category) => {
          const active = selected.includes(category.key);
          return (
            <Pressable
              key={category.key}
              onPress={() => toggle(category.key)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${category.label}${active ? ', selected' : ''}`}
              style={[styles.tile, { width: tileWidth, borderColor: active ? theme.accent : theme.border }]}>
              <ImageBackground source={category.image} style={styles.tileImage} imageStyle={styles.tileImageRadius}>
                <View style={styles.tileScrim} />
                <Text style={styles.tileLabel}>{interestLabel(category.key)}</Text>
                {active ? (
                  <View style={[styles.check, { backgroundColor: theme.accent }]}>
                    <Ionicons name="checkmark" size={16} color={theme.background} />
                  </View>
                ) : null}
              </ImageBackground>
            </Pressable>
          );
        })}
        <View style={{ width: '100%', height: 96 }} />
      </ScrollView>
      <View style={[styles.footer, { paddingHorizontal: gutter, borderTopColor: theme.border, backgroundColor: theme.background }]}>
        {error ? <Text style={[type.caption, { color: theme.danger, marginBottom: 8 }]}>{error}</Text> : null}
        <Text style={[type.caption, { color: theme.textMuted, marginBottom: 8 }]}>
          {selected.length} selected {selected.length < 3 ? `· pick ${3 - selected.length} more` : ''}
        </Text>
        <Pressable
          onPress={() => void continueWithInterests()}
          disabled={saving || selected.length < 3}
          accessibilityRole="button"
          accessibilityLabel="Continue with selected interests"
          style={[styles.primary, { backgroundColor: selected.length >= 3 ? theme.accent : theme.surface }]}>
          <Text style={[type.bodyStrong, { color: selected.length >= 3 ? theme.background : theme.textMuted }]}>
            {saving ? 'Saving…' : 'Continue'}
          </Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 14, paddingBottom: 6 },
  intro: { fontSize: 14, lineHeight: 20, paddingBottom: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: { height: 132, borderRadius: 14, borderWidth: 2, overflow: 'hidden' },
  tileImage: { flex: 1, justifyContent: 'flex-end', padding: 10 },
  tileImageRadius: { borderRadius: 12 },
  tileScrim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.28)' },
  tileLabel: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  check: { position: 'absolute', top: 8, right: 8, width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  footer: { paddingTop: 10, paddingBottom: 10, borderTopWidth: StyleSheet.hairlineWidth },
  primary: { minHeight: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  loading: { paddingVertical: 40, alignItems: 'center' },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  avatar: { width: 46, height: 46, borderRadius: 23 },
  followButton: { minHeight: 40, paddingHorizontal: 14, borderRadius: 8, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth },
  contactsCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, marginTop: 18 },
  smallButton: { minHeight: 40, paddingHorizontal: 12, borderRadius: 8, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth },
});
