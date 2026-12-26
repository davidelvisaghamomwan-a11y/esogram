import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { CustomSlider } from '@/components/create/editor/CustomSlider';
import { TOUCH_TARGET } from '@/lib/layout';
import { editorChromeColors as chrome } from '@/lib/theme';

export type MotionBlurSession = {
  clipId: string;
  value: number;
  error?: string | null;
  onChange: (value: number) => void;
  onFinish: (apply: boolean) => void;
};

export function MotionBlurSheet({ session }: { session: MotionBlurSession }) {
  return <View style={styles.sheet}>
    <View style={styles.header}>
      <Pressable accessibilityRole="button" accessibilityLabel="Cancel motion blur" onPress={() => session.onFinish(false)} style={styles.action}>
        <Ionicons name="close" size={27} color={chrome.text} />
      </Pressable>
      <Text accessibilityRole="header" style={styles.title}>Motion blur</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Apply motion blur" disabled={Boolean(session.error)}
        accessibilityState={{ disabled: Boolean(session.error) }} onPress={() => session.onFinish(true)} style={styles.action}>
        <Ionicons name="checkmark" size={27} color={chrome.text} />
      </Pressable>
    </View>
    <Text style={styles.label}>Strength · {Math.round(session.value * 100)}</Text>
    <CustomSlider label="Motion blur strength" value={session.value * 100} min={0} max={100} step={1}
      onChange={(value) => session.onChange(value / 100)} onChangeEnd={(value) => session.onChange(value / 100)}
      trackColor={chrome.surfaceRaised} fillColor={chrome.text} thumbColor={chrome.text} />
    {session.error ? <Text accessibilityRole="alert" style={styles.label}>{session.error}</Text> : null}
  </View>;
}

const styles = StyleSheet.create({
  sheet: { minHeight: 160, backgroundColor: chrome.dock, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 18, paddingBottom: 12 },
  header: { minHeight: TOUCH_TARGET, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  action: { width: TOUCH_TARGET, height: TOUCH_TARGET, alignItems: 'center', justifyContent: 'center' },
  title: { color: chrome.text, fontSize: 16, fontWeight: '700' },
  label: { color: chrome.subtle, fontSize: 13, textAlign: 'center' },
});
