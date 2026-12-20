/**
 * Keeps a profile render error inside the profile route.
 *
 * The route loads the account row before the screen starts. If a row still
 * fails to draw, the whole app must not close: this boundary shows the same
 * "Profile not found" page the screen uses for a missing account.
 */
import { Component, type ReactNode } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useTheme } from '@/lib/theme';
import { goBack } from '@/utils/navigation';

type Props = { children: ReactNode };
type State = { failed: boolean };

export class ProfileBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: { componentStack?: string | null }) {
    // The dev console keeps the cause.
    console.log('Profile render failed:', error?.message, info?.componentStack);
  }

  render() {
    if (this.state.failed) {
      return <Fallback onBack={() => goBack('/home')} />;
    }
    return this.props.children;
  }
}

function Fallback({ onBack }: { onBack: () => void }) {
  const theme = useTheme();
  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <Ionicons name="person-circle-outline" size={64} color={theme.textMuted} />
      <Text style={[styles.title, { color: theme.text }]}>Profile not found</Text>
      <Text style={[styles.text, { color: theme.textMuted }]}>
        This account could not be loaded. Go back and try again.
      </Text>
      <Pressable
        onPress={onBack}
        style={[styles.button, { backgroundColor: theme.surface, borderColor: theme.border }]}
        accessibilityRole="button"
        accessibilityLabel="Back">
        <Text style={[styles.buttonText, { color: theme.text }]}>Back</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 32 },
  title: { fontSize: 20, fontWeight: '700' },
  text: { fontSize: 14, textAlign: 'center' },
  button: {
    marginTop: 8,
    minHeight: 44,
    paddingHorizontal: 24,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { fontSize: 15, fontWeight: '600' },
});
