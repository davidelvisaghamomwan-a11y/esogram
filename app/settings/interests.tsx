/**
 * /settings/interests — edit the topics used by Feed, Reels and Explore.
 * The user can pick topics or reset suggested content at any time.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  SectionHeader,
  SettingsGroup,
  SettingsNote,
  SettingsRow,
  SettingsScreen,
} from '@/components/settings/ui';
import { Notice, useNotice } from '@/components/profile/ui';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';
import { INTEREST_CATEGORIES, interestLabel } from '@/lib/interestCategories';
import {
  fetchOnboarding,
  resetRankingInterests,
  saveOnboardingPreferences,
} from '@/lib/rankingApi';
import { confirm } from '@/utils/confirm';

export default function InterestsSettingsScreen() {
  const theme = useTheme();
  const { notice, show } = useNotice();
  const [selected, setSelected] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    void fetchOnboarding()
      .then((state) => {
        if (!alive) return;
        setSelected(state.selected);
      })
      .catch(() => {
        if (alive) setSelected([]);
      })
      .finally(() => {
        if (alive) setLoaded(true);
      });
    return () => { alive = false; };
  }, []);

  const toggle = (key: string) => {
    setSelected((current) => (
      current.includes(key) ? current.filter((item) => item !== key) : [...current, key]
    ));
  };

  const save = async () => {
    if (busy) return;
    if (selected.length < 3) {
      show('Pick at least 3 interests to save.');
      return;
    }
    setBusy(true);
    try {
      await saveOnboardingPreferences({ interests: selected });
      show('Interests saved. Your next feed uses them.');
    } catch {
      show('Could not save interests. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    const ok = await confirm({
      title: 'Reset suggested content?',
      message: 'Your learned interest history, selected interests, locale and hidden topics are deleted. Your likes, comments and follows do not change. Pick interests again to personalize your feed.',
      confirmLabel: 'Reset',
      destructive: true,
    });
    if (!ok) return;
    await resetRankingInterests().catch(() => {});
    setSelected([]);
    show('Suggested content reset');
  };

  return (
    <SettingsScreen title="Interests">
      <SectionHeader title="Your interests" />
      <SettingsGroup footer="Pick at least 3. These topics shape your first Feed, Reels and Explore. You can change them at any time.">
        <View style={styles.chips}>
          {INTEREST_CATEGORIES.map((category) => {
            const active = selected.includes(category.key);
            return (
              <Pressable
                key={category.key}
                onPress={() => toggle(category.key)}
                disabled={!loaded}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`${category.label}${active ? ', selected' : ''}`}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? theme.accent : theme.surface,
                    borderColor: active ? theme.accent : theme.border,
                  },
                ]}>
                <Ionicons
                  name={active ? 'checkmark-circle' : 'add-circle-outline'}
                  size={18}
                  color={active ? theme.background : theme.textMuted}
                />
                <Text style={[type.body, { color: active ? theme.background : theme.text }]}>
                  {interestLabel(category.key)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </SettingsGroup>

      <SettingsGroup>
        <SettingsRow
          title={busy ? 'Saving…' : 'Save interests'}
          subtitle={`${selected.length} selected${selected.length < 3 ? ' · pick at least 3' : ''}`}
          icon="checkmark-done-outline"
          onPress={() => void save()}
        />
        <SettingsRow
          title="Reset suggested content"
          subtitle="Delete learned history and hidden topics"
          icon="refresh-outline"
          destructive
          onPress={() => void reset()}
        />
      </SettingsGroup>

      <SettingsNote
        text="Signals only change ranking. Location uses country and city only, never exact GPS. Language matching boosts content in your app language."
        icon="shield-checkmark-outline"
      />
      <Notice message={notice} />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 12 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 12, borderRadius: 22, borderWidth: 1 },
});
