/** TEMPORARY debug banner: safe-area insets, RN StatusBar height, window height. Remove after the device check. */
import { useState } from 'react';
import { Modal, Pressable, StatusBar, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export function DebugInsetsOverlay() {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [visible, setVisible] = useState(true);
  const lines = [
    `insets.top ${insets.top}`,
    `insets.bottom ${insets.bottom}`,
    `StatusBar.currentHeight ${StatusBar.currentHeight ?? 'n/a'}`,
    `window.height ${height}`,
  ].join('\n');
  return (
    <Modal visible={visible} transparent animationType="none" statusBarTranslucent onRequestClose={() => setVisible(false)}>
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <Pressable
          onPress={() => setVisible(false)}
          accessibilityRole="button"
          accessibilityLabel="Hide debug banner"
          style={{ backgroundColor: '#FFEB3B', padding: 16, borderRadius: 8, zIndex: 9999, elevation: 9999 }}>
          <Text style={{ color: '#000000', fontSize: 16, fontWeight: '700' }}>{lines}</Text>
          <Text style={{ color: '#000000', fontSize: 12, marginTop: 8 }}>Tap to hide</Text>
        </Pressable>
      </View>
    </Modal>
  );
}
