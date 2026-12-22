/**
 * Small banner shown once after a freeze or crash report is uploaded:
 * "Freeze report sent, Report ID DG-XXXX". Tap it to open the diagnostics page.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { clearDiagnosticsNotice, getDiagnosticsState, subscribeDiagnostics } from '@/lib/diagnostics';
import { router } from 'expo-router';

export function DiagnosticsToast() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [notice, setNotice] = useState(() => getDiagnosticsState().notice);

  useEffect(() => {
    const sync = () => setNotice(getDiagnosticsState().notice);
    const unsubscribe = subscribeDiagnostics(sync);
    sync();
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => {
      clearDiagnosticsNotice();
      setNotice(null);
    }, 8000);
    return () => clearTimeout(timer);
  }, [notice]);

  if (!notice) return null;

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { top: insets.top + 8 }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${notice.title}, Report ID ${notice.reportId}`}
        onPress={() => {
          clearDiagnosticsNotice();
          setNotice(null);
          router.push('/help/diagnostics' as never);
        }}
        style={[styles.card, { backgroundColor: theme.text, borderColor: theme.border }]}>
        <Ionicons name="checkmark-circle" size={20} color={theme.background} />
        <Text style={[styles.text, { color: theme.background }]} numberOfLines={2}>
          {notice.title}, Report ID {notice.reportId}
        </Text>
        <Ionicons name="close" size={18} color={theme.background} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 12, right: 12, zIndex: 50, alignItems: 'center' },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 10,
    maxWidth: 520,
    width: '100%',
  },
  text: { flex: 1, fontSize: 13, fontWeight: '600' },
});
