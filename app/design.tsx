/**
 * The design system, on one screen — /design
 *
 * Every token and every component state in one place: the type scale, the
 * palette, the spacing steps, the radii, the three shadows, and the buttons,
 * fields, cards and badges with their default, pressed, focused, disabled and
 * loading states.
 *
 * Use it to check a change to `lib/typography.ts`, `lib/design.ts` or
 * `lib/theme.tsx` in both the light and the dark theme.
 */
import { Ionicons } from '@expo/vector-icons';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Badge, Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';
import { BORDER, ELEVATION, RADIUS, SPACE, type SpaceToken } from '@/lib/design';
import { useLayout } from '@/lib/layout';
import { useTheme, type ThemeMode } from '@/lib/theme';
import { type, type TypeToken } from '@/lib/typography';
import { goBack } from '@/utils/navigation';

const TYPE_ROWS: { token: TypeToken; sample: string }[] = [
  { token: 'display', sample: 'Display 34' },
  { token: 'h1', sample: 'Heading one' },
  { token: 'h2', sample: 'Heading two' },
  { token: 'h3', sample: 'Heading three' },
  { token: 'body', sample: 'Body text sits at 15 over 22, the reading size.' },
  { token: 'bodyStrong', sample: 'Body strong carries a name or a value.' },
  { token: 'label', sample: 'Label' },
  { token: 'button', sample: 'Button' },
  { token: 'caption', sample: 'Caption: timestamps and hints' },
  { token: 'overline', sample: 'Overline' },
];

const SPACE_STEPS: SpaceToken[] = ['xs', 'sm', 'md', 'lg', 'xl', 'xxl', 'xxxl', 'huge', 'giant'];

export default function DesignScreen() {
  const theme = useTheme();
  const { gutter, contentMax } = useLayout();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('not-an-email');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const modes: ThemeMode[] = ['system', 'light', 'dark'];

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Button label="Back" variant="ghost" size="sm" icon="chevron-back" onPress={() => goBack('/home')} />
        <Text style={[type.h3, { color: theme.text }]}>Design system</Text>
        <View style={{ width: 72 }} />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.body,
          { paddingHorizontal: gutter, maxWidth: contentMax, width: '100%', alignSelf: 'center' },
        ]}
        showsVerticalScrollIndicator={false}>
        {/* Theme */}
        <Section title="Theme" theme={theme}>
          <View style={styles.row}>
            {modes.map((mode) => (
              <Button
                key={mode}
                label={mode === 'system' ? 'System' : mode === 'light' ? 'Light' : 'Dark'}
                size="sm"
                variant={theme.mode === mode ? 'primary' : 'secondary'}
                onPress={() => theme.setMode(mode)}
              />
            ))}
          </View>
          <Text style={[type.caption, { color: theme.textMuted }]}>
            Now: {theme.isDark ? 'dark' : 'light'} palette. Every colour below comes from `useTheme()`.
          </Text>
        </Section>

        {/* Typography */}
        <Section title="Typography" theme={theme}>
          {TYPE_ROWS.map((row) => (
            <View key={row.token} style={[styles.typeRow, { borderBottomColor: theme.border }]}>
              <Text style={[type[row.token], { color: theme.text }]}>{row.sample}</Text>
              <Text style={[type.caption, { color: theme.textMuted }]}>
                {row.token} · {type[row.token].fontSize}/{type[row.token].lineHeight} ·{' '}
                {String(type[row.token].fontWeight)}
              </Text>
            </View>
          ))}
        </Section>

        {/* Palette */}
        <Section title="Palette" theme={theme}>
          <View style={styles.swatches}>
            {(
              [
                ['background', theme.background],
                ['surface', theme.surface],
                ['surfaceAlt', theme.surfaceAlt],
                ['elevated', theme.elevated],
                ['border', theme.border],
                ['text', theme.text],
                ['textMuted', theme.textMuted],
                ['accent', theme.accent],
                ['accentSoft', theme.accentSoft],
                ['success', theme.success],
                ['warning', theme.warning],
                ['danger', theme.danger],
                ['focus', theme.focus],
              ] as const
            ).map(([name, value]) => (
              <View key={name} style={styles.swatch}>
                <View
                  style={[
                    styles.chip,
                    { backgroundColor: value, borderColor: theme.border, borderWidth: BORDER.thin },
                  ]}
                />
                <Text style={[type.caption, { color: theme.text }]} numberOfLines={1}>
                  {name}
                </Text>
                <Text style={[type.caption, { color: theme.textMuted }]} numberOfLines={1}>
                  {value}
                </Text>
              </View>
            ))}
          </View>
        </Section>

        {/* Spacing */}
        <Section title="Spacing" theme={theme}>
          {SPACE_STEPS.map((step) => (
            <View key={step} style={styles.spaceRow}>
              <Text style={[type.caption, { color: theme.textMuted, width: 56 }]}>{step}</Text>
              <View style={[styles.spaceBar, { width: SPACE[step], backgroundColor: theme.accent }]} />
              <Text style={[type.caption, { color: theme.textMuted }]}>{SPACE[step]}</Text>
            </View>
          ))}
        </Section>

        {/* Radii and elevation */}
        <Section title="Corners and shadows" theme={theme}>
          <View style={styles.row}>
            {(['xs', 'sm', 'md', 'lg', 'xl', 'pill'] as const).map((radius) => (
              <View key={radius} style={styles.radiusCell}>
                <View
                  style={[
                    styles.radiusBox,
                    { borderRadius: RADIUS[radius], backgroundColor: theme.accentSoft, borderColor: theme.border },
                  ]}
                />
                <Text style={[type.caption, { color: theme.textMuted }]}>{radius}</Text>
              </View>
            ))}
          </View>
          <View style={styles.row}>
            {(['low', 'medium', 'high'] as const).map((level) => (
              <View
                key={level}
                style={[
                  styles.elevationBox,
                  { backgroundColor: theme.elevated, borderColor: theme.border },
                  ELEVATION[level],
                ]}>
                <Text style={[type.caption, { color: theme.text }]}>{level}</Text>
              </View>
            ))}
          </View>
        </Section>

        {/* Buttons */}
        <Section title="Buttons" theme={theme}>
          <View style={styles.row}>
            <Button label="Primary" onPress={() => {}} />
            <Button label="Secondary" variant="secondary" onPress={() => {}} />
            <Button label="Ghost" variant="ghost" onPress={() => {}} />
            <Button label="Danger" variant="danger" onPress={() => {}} />
          </View>
          <View style={styles.row}>
            <Button label="Small" size="sm" onPress={() => {}} />
            <Button label="Medium" size="md" onPress={() => {}} />
            <Button label="Large" size="lg" onPress={() => {}} />
          </View>
          <View style={styles.row}>
            <Button label="With icon" icon="sparkles" onPress={() => {}} />
            <Button label="Disabled" disabled onPress={() => {}} />
            <Button
              label={busy ? 'Saving' : 'Loading'}
              loading={busy}
              onPress={() => {
                setBusy(true);
                setTimeout(() => setBusy(false), 1600);
              }}
            />
          </View>
          <Button label="Full width" fullWidth onPress={() => {}} />
        </Section>

        {/* Fields */}
        <Section title="Text fields" theme={theme}>
          <TextField
            label="Name"
            value={name}
            onChangeText={setName}
            placeholder="Your name"
            helper="This is the name on your profile."
            icon="person-outline"
          />
          <TextField
            label="Email"
            value={email}
            onChangeText={setEmail}
            error="Enter a valid email address."
            icon="mail-outline"
            keyboardType="email-address"
            autoCapitalize="none"
          />
          <TextField
            label="Locked"
            value="You cannot change this"
            disabled
            icon="lock-closed-outline"
            helper="A disabled field is dimmed and takes no tap."
          />
          <TextField
            label="Note"
            value={note}
            onChangeText={setNote}
            placeholder="Write a note…"
            multiline
            helper="A multi-line field grows to 96."
          />
        </Section>

        {/* Cards and badges */}
        <Section title="Cards and badges" theme={theme}>
          <Card>
            <Text style={[type.h3, { color: theme.text }]}>Card title</Text>
            <Text style={[type.body, { color: theme.textMuted }]}>
              A surface with a hairline border and a low shadow. Press it to see the pressed state.
            </Text>
            <View style={styles.row}>
              <Badge label="Neutral" />
              <Badge label="Accent" tone="accent" />
              <Badge label="Success" tone="success" />
              <Badge label="Warning" tone="warning" />
              <Badge label="Danger" tone="danger" />
            </View>
          </Card>
          <Card onPress={() => {}} accessibilityLabel="Pressable card">
            <View style={styles.rowBetween}>
              <Text style={[type.bodyStrong, { color: theme.text }]}>Pressable card</Text>
              <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
            </View>
            <Text style={[type.caption, { color: theme.textMuted }]}>Hover lifts it; press dims it.</Text>
          </Card>
        </Section>

        {/* Empty and loading */}
        <Section title="Empty and loading" theme={theme}>
          <Card flat>
            <View style={styles.empty}>
              <Ionicons name="albums-outline" size={36} color={theme.textMuted} />
              <Text style={[type.h3, { color: theme.text }]}>Nothing here yet</Text>
              <Text style={[type.caption, { color: theme.textMuted }]}>An empty state says what to do next.</Text>
              <Button label="Create one" size="sm" onPress={() => {}} />
            </View>
          </Card>
          <Card flat>
            <View style={styles.empty}>
              <ActivityIndicator color={theme.accent} />
              <Text style={[type.caption, { color: theme.textMuted }]}>Loading…</Text>
            </View>
          </Card>
        </Section>
      </ScrollView>
    </SafeAreaView>
  );
}

function Section({
  title,
  theme,
  children,
}: {
  title: string;
  theme: ReturnType<typeof useTheme>;
  children: ReactNode;
}) {
  return (
    <View style={styles.section}>
      <Text style={[type.overline, { color: theme.textMuted }]}>{title}</Text>
      <View style={styles.sectionBody}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 56,
    paddingHorizontal: SPACE.sm,
    borderBottomWidth: BORDER.hairline,
  },
  body: { paddingTop: SPACE.lg, paddingBottom: SPACE.giant, gap: SPACE.xxl },
  section: { gap: SPACE.sm },
  sectionBody: { gap: SPACE.md },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: SPACE.sm },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  typeRow: { gap: SPACE.xxs, paddingBottom: SPACE.sm, borderBottomWidth: BORDER.hairline },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.md },
  swatch: { width: 96, gap: SPACE.xxs },
  chip: { height: 44, borderRadius: RADIUS.sm },
  spaceRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm },
  spaceBar: { height: 12, borderRadius: RADIUS.xs },
  radiusCell: { alignItems: 'center', gap: SPACE.xxs },
  radiusBox: { width: 44, height: 44, borderWidth: BORDER.thin },
  elevationBox: {
    width: 88,
    height: 56,
    borderRadius: RADIUS.md,
    borderWidth: BORDER.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: { alignItems: 'center', gap: SPACE.sm, paddingVertical: SPACE.lg },
});
