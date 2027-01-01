import { useAndroidBackFallback } from '@/hooks/useAndroidBackFallback';
/**
 * AI settings — /ai/settings?persona=aria
 *
 * The persona's settings: response style, language, notifications, and clear
 * history with the spec's exact dialog. "Done" saves through `aiRepo.save` and
 * closes the screen. Leaving with unsaved changes asks to discard them.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader } from '@/components/ui/AppHeader';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { ListRow } from '@/components/ui/ListRow';
import { Sheet, SheetRow } from '@/components/ui/Sheet';
import { SPACE } from '@/lib/design';
import { confirm } from '@/utils/confirm';
import { useNotice, Notice } from '@/components/profile/ui';
import { aiRepo } from '@/lib/spec/repository';
import type { AIPersona } from '@/lib/spec/fixtures';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';
import { goBack } from '@/utils/navigation';

const STYLES: AIPersona['responseStyle'][] = ['Friendly', 'Concise', 'Playful', 'Formal'];
const LANGUAGES = ['English (US)', 'English (UK)', 'Español', 'Français'];

export default function AISettingsScreen() {
  useAndroidBackFallback('/ai');
  const theme = useTheme();
  const params = useLocalSearchParams<{ persona?: string }>();
  const [persona, setPersona] = useState<AIPersona | null>(null);
  const [style, setStyle] = useState<AIPersona['responseStyle']>('Friendly');
  const [language, setLanguage] = useState('English (US)');
  const [notifications, setNotifications] = useState(true);
  const [dirty, setDirty] = useState(false);
  const [stylePicker, setStylePicker] = useState(false);
  const [languagePicker, setLanguagePicker] = useState(false);
  const [busy, setBusy] = useState(false);
  const { notice, show } = useNotice();

  useEffect(() => {
    aiRepo.persona(typeof params.persona === 'string' ? params.persona : 'aria').then((result) => {
      if (result.status !== 'ok') return;
      setPersona(result.data);
      setStyle(result.data.responseStyle);
      setLanguage(result.data.language);
      setNotifications(result.data.notifications);
    });
  }, [params.persona]);

  const done = async () => {
    if (!persona) return;
    setBusy(true);
    await aiRepo.save(persona.id, { responseStyle: style, language, notifications });
    setBusy(false);
    goBack('/ai');
  };

  const back = async () => {
    if (!dirty) {
      goBack('/ai');
      return;
    }
    const leave = await confirm({
      title: 'Discard changes?',
      message: 'Your changes to these settings will not be saved.',
      confirmLabel: 'Discard',
      destructive: true,
    });
    if (leave) goBack('/ai');
  };

  const clearHistory = async () => {
    const ok = await confirm({
      title: 'Clear conversation history',
      message: `This will permanently delete your conversation history with ${persona?.name.split(' — ')[0] ?? 'this AI'}. This can't be undone.`,
      confirmLabel: 'DELETE',
      destructive: true,
    });
    if (!ok) return;
    await aiRepo.clearHistory(persona?.id ?? 'aria');
    show('Conversation history cleared');
  };

  if (!persona) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}>
        <AppHeader title="AI settings" />
        <View style={styles.center}>
          <ActivityIndicator color={theme.accent} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['bottom']}>
      <AppHeader
        title="AI settings"
        subtitle={persona.name}
        onBack={() => void back()}
        textAction={{ label: 'Done', onPress: () => void done(), disabled: busy }}
      />
      <View style={styles.content}>
        <Card style={styles.note}>
          <Ionicons name="information-circle-outline" size={18} color={theme.textMuted} />
          <Text style={[type.caption, { color: theme.textMuted, flex: 1 }]}>
            {"You're editing settings for this AI conversation."}
          </Text>
        </Card>

        <Card style={styles.group} padding={0}>
          <ListRow
            title="Response style"
            subtitle="How long and how playful the answers are"
            right={<Text style={[type.label, { color: theme.accent }]}>{style}</Text>}
            onPress={() => setStylePicker(true)}
          />
          <ListRow
            title="Language"
            right={<Text style={[type.label, { color: theme.accent }]}>{language}</Text>}
            onPress={() => setLanguagePicker(true)}
          />
          <View style={[styles.switchRow, { borderTopColor: theme.border }]}>
            <View style={styles.switchBody}>
              <Text style={[type.label, { color: theme.text }]}>Notifications</Text>
              <Text style={[type.caption, { color: theme.textMuted }]}>
                Get a push when your AI finishes a long answer.
              </Text>
            </View>
            <Switch
              value={notifications}
              onValueChange={(next) => {
                setNotifications(next);
                setDirty(true);
              }}
              accessibilityLabel="Notifications"
              trackColor={{ true: theme.accent, false: theme.border }}
              thumbColor="#FFFFFF"
            />
          </View>
        </Card>

        <Card style={styles.group} padding={0}>
          <ListRow
            title="Clear conversation history"
            subtitle="Deletes this conversation for good"
            destructive
            onPress={() => void clearHistory()}
            divider={false}
          />
        </Card>

        <Button label="Done" onPress={() => void done()} loading={busy} fullWidth />
      </View>

      <Sheet visible={stylePicker} onClose={() => setStylePicker(false)} title="Response style">
        {STYLES.map((option) => (
          <SheetRow
            key={option}
            label={option}
            selected={style === option}
            onPress={() => {
              setStyle(option);
              setDirty(true);
              setStylePicker(false);
            }}
          />
        ))}
      </Sheet>

      <Sheet visible={languagePicker} onClose={() => setLanguagePicker(false)} title="Language">
        {LANGUAGES.map((option) => (
          <SheetRow
            key={option}
            label={option}
            selected={language === option}
            onPress={() => {
              setLanguage(option);
              setDirty(true);
              setLanguagePicker(false);
            }}
          />
        ))}
      </Sheet>

      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { padding: SPACE.lg, gap: SPACE.md },
  note: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm },
  group: { overflow: 'hidden' },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.md,
    paddingHorizontal: SPACE.lg,
    paddingVertical: SPACE.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  switchBody: { flex: 1, gap: SPACE.xxs },
});
