/**
 * App error guard.
 *
 * A render error in any screen would otherwise take the whole app down: on a
 * release Android build that closes the app with no message. This boundary
 * catches the error, keeps the app open, and shows a short message with a
 * "Try again" button. The error is saved silently to diagnostics; raw error
 * text and stack traces are never shown on screen.
 *
 * It is a class because only a class can catch render errors in React.
 */
import { Component, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/lib/theme';
import { recordCrash } from '@/lib/diagnostics';

type Colors = {
  background: string;
  text: string;
  textMuted: string;
  accent: string;
  onAccent: string;
  border: string;
};

type Props = {
  children: ReactNode;
  colors: Colors;
};

type State = {
  failed: boolean;
  key: number;
};

class Boundary extends Component<Props, State> {
  state: State = { failed: false, key: 0 };

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    // Reachable in a device log (adb logcat / Xcode) as "ESOGRAM CRASH".
    const detail = error instanceof Error ? `${error.message}\n${error.stack ?? ''}` : String(error);
    console.error('ESOGRAM CRASH', detail);
    // Save on the phone and upload on next open; the Report ID is shown in Help.
    try { recordCrash(error, 'error_boundary'); } catch { /* Never block the fallback screen. */ }
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const { background, text, textMuted, accent, onAccent } = this.props.colors;
    return (
      <View style={[styles.root, { backgroundColor: background }]}>
        <ScrollView contentContainerStyle={styles.body}>
          <Text style={[styles.title, { color: text }]}>Something went wrong</Text>
          <Text style={[styles.lead, { color: textMuted }]}>
            This screen stopped. The rest of the app still works.
          </Text>
          <Pressable
            onPress={() => this.setState({ failed: false, key: this.state.key + 1 })}
            accessibilityRole="button"
            accessibilityLabel="Try again"
            style={[styles.button, { backgroundColor: accent }]}>
            <Text style={[styles.buttonText, { color: onAccent }]}>Try again</Text>
          </Pressable>
        </ScrollView>
      </View>
    );
  }
}

/** The theme comes from a hook here, so the class above stays hook-free. */
export function AppErrorBoundary({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return (
    <Boundary
      colors={{
        background: theme.background,
        text: theme.text,
        textMuted: theme.textMuted,
        accent: theme.accent,
        onAccent: theme.onAccent,
        border: theme.border,
      }}>
      {children}
    </Boundary>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  body: { padding: 24, paddingTop: 80, gap: 12 },
  title: { fontSize: 20, fontWeight: '700' },
  lead: { fontSize: 14, lineHeight: 20 },
  button: {
    alignSelf: 'flex-start',
    minHeight: 44,
    borderRadius: 10,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  buttonText: { fontSize: 15, fontWeight: '700' },
});
