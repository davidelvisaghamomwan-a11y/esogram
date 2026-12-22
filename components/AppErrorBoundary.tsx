/**
 * App error guard.
 *
 * A render error in any screen would otherwise take the whole app down: on a
 * release Android build that closes the app with no message. This boundary
 * catches the error, keeps the app open, and shows what broke, so the fault can
 * be reported from the phone instead of guessed at.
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
  message: string;
  stack: string;
  key: number;
};

class Boundary extends Component<Props, State> {
  state: State = { message: '', stack: '', key: 0 };

  static getDerivedStateFromError(error: unknown): Partial<State> {
    let message = 'Unknown error';
    let stack = '';
    if (error instanceof Error) {
      message = error.message || error.name || message;
      stack = error.stack ?? '';
    } else if (typeof error === 'string') {
      message = error || message;
    } else if (error && typeof error === 'object') {
      const record = error as { message?: unknown; stack?: unknown };
      message = typeof record.message === 'string' && record.message ? record.message : message;
      stack = typeof record.stack === 'string' ? record.stack : '';
    }
    return { message, stack };
  }

  componentDidCatch(error: unknown) {
    // Reachable in a device log (adb logcat / Xcode) as "ESOGRAM CRASH".
    const detail = error instanceof Error ? `${error.message}\n${error.stack ?? ''}` : String(error);
    console.error('ESOGRAM CRASH', detail);
    // Save on the phone and upload on next open; the Report ID is shown in Help.
    try { recordCrash(error, 'error_boundary'); } catch { /* Never block the fallback screen. */ }
  }

  render() {
    if (!this.state.message) return this.props.children;
    const { background, text, textMuted, accent, onAccent, border } = this.props.colors;
    return (
      <View style={[styles.root, { backgroundColor: background }]}>
        <ScrollView contentContainerStyle={styles.body}>
          <Text style={[styles.title, { color: text }]}>Something went wrong</Text>
          <Text style={[styles.lead, { color: textMuted }]}>
            This screen stopped. The rest of the app still works.
          </Text>
          <Text style={[styles.message, { color: text, borderColor: border }]}>
            {this.state.message}
          </Text>
          {this.state.stack ? (
            <Text style={[styles.stack, { color: textMuted }]} numberOfLines={12}>
              {this.state.stack}
            </Text>
          ) : null}
          <Pressable
            onPress={() => this.setState({ message: '', stack: '', key: this.state.key + 1 })}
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
  message: {
    fontSize: 14,
    lineHeight: 20,
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
  },
  stack: { fontSize: 11, lineHeight: 15 },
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
