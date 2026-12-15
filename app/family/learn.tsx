/**
 * Parental access education — /family/learn
 *
 * screens.md, "Parental Access Education": what supervision shows a parent and
 * what stays private, before the pairing step.
 */
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader } from '@/components/ui/AppHeader';
import { Button } from '@/components/ui/Button';
import { BORDER, RADIUS, SPACE } from '@/lib/design';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';
import { go, goBack } from '@/utils/navigation';

const POINTS = [
  {
    icon: 'time-outline' as const,
    title: 'Time on Esogram',
    body: 'Parents can see how much time you spend on Esogram.',
  },
  {
    icon: 'hourglass-outline' as const,
    title: 'Daily time limits',
    body: 'Parents can set daily time limits for your account.',
  },
  {
    icon: 'chatbubble-ellipses-outline' as const,
    title: 'Private messages',
    body: 'Your messages remain private. Parents cannot read them.',
  },
  {
    icon: 'people-outline' as const,
    title: 'Who you follow',
    body: 'Parents can see the accounts you follow and the accounts that follow you.',
  },
];

export default function FamilyLearnScreen() {
  const theme = useTheme();
  const [open, setOpen] = useState<number | null>(0);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['bottom']}>
      <AppHeader title="Supervision" onBack={() => goBack('/family')} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.hero, { backgroundColor: theme.accentSoft }]}>
          <Ionicons name="shield-checkmark-outline" size={46} color={theme.accent} />
        </View>
        <Text style={[type.h2, { color: theme.text, textAlign: 'center' }]}>
          Understand how supervision works
        </Text>
        <Text style={[type.body, { color: theme.textMuted, textAlign: 'center' }]}>
          {"Here's what supervision means for the account it covers."}
        </Text>

        {POINTS.map((point, index) => {
          const expanded = open === index;
          return (
            <Pressable
              key={point.title}
              onPress={() => setOpen(expanded ? null : index)}
              accessibilityRole="button"
              accessibilityLabel={point.title}
              accessibilityState={{ expanded }}
              style={[styles.row, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <View style={[styles.iconCircle, { backgroundColor: theme.surfaceAlt }]}>
                <Ionicons name={point.icon} size={20} color={theme.text} />
              </View>
              <View style={styles.body}>
                <Text style={[type.label, { color: theme.text }]}>{point.title}</Text>
                {expanded ? (
                  <Text style={[type.body, { color: theme.textMuted }]}>{point.body}</Text>
                ) : null}
              </View>
              <Ionicons
                name={expanded ? 'chevron-up' : 'chevron-down'}
                size={18}
                color={theme.textMuted}
              />
            </Pressable>
          );
        })}

        <Button
          label="Learn more"
          variant="ghost"
          icon="open-outline"
          onPress={() => go('/settings/help')}
        />
        <Button label="Got it" fullWidth onPress={() => go('/family/pair')} />
        <Button label="Not now" variant="ghost" fullWidth onPress={() => goBack('/family')} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: SPACE.lg, gap: SPACE.md, paddingBottom: SPACE.xxl },
  hero: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.md,
    padding: SPACE.md,
    borderRadius: RADIUS.md,
    borderWidth: BORDER.hairline,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flex: 1, gap: SPACE.xxs },
});
