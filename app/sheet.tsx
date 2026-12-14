/**
 * Bottom sheet showcase — /sheet
 *
 * The spec lists BottomSheetScreen as its own screen. This is the shared sheet
 * with every row type on it, so the component can be checked in one place.
 */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader } from '@/components/ui/AppHeader';
import { Button } from '@/components/ui/Button';
import { Sheet, SheetRow } from '@/components/ui/Sheet';
import { SPACE } from '@/lib/design';
import { useNotice, Notice } from '@/components/profile/ui';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';

export default function BottomSheetScreen() {
  const theme = useTheme();
  const [open, setOpen] = useState(true);
  const [choice, setChoice] = useState('Top comments');
  const { notice, show } = useNotice();

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['bottom']}>
      <AppHeader title="Bottom sheet" />
      <View style={styles.content}>
        <Text style={[type.body, { color: theme.textMuted }]}>
          One sheet serves pickers, confirmations and short settings lists. It closes on a
          backdrop tap and on the system back gesture.
        </Text>
        <Text style={[type.label, { color: theme.text }]}>Chosen: {choice}</Text>
        <Button label="Open the sheet" onPress={() => setOpen(true)} />
      </View>

      <Sheet
        visible={open}
        onClose={() => setOpen(false)}
        title="Sheet"
        description="Tap a row to choose it.">
        {['Top comments', 'Newest first', 'Oldest first'].map((label) => (
          <SheetRow
            key={label}
            label={label}
            selected={choice === label}
            onPress={() => {
              setChoice(label);
              setOpen(false);
              show(`${label} selected`);
            }}
          />
        ))}
        <SheetRow label="Report" icon="flag-outline" destructive onPress={() => setOpen(false)} />
      </Sheet>

      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: SPACE.lg, gap: SPACE.md },
});
