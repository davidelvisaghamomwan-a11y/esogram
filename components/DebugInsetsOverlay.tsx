/** TEMPORARY debug overlay: safe-area insets, RN StatusBar height, window height. Remove after the device check. */
import { StatusBar, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export function DebugInsetsOverlay() {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, zIndex: 9999, elevation: 99 }}>
      <Text style={{ color: '#FF0000', fontSize: 11, fontWeight: '700', backgroundColor: 'rgba(0,0,0,0.6)' }}>
        {`DBG insets.top ${insets.top}  insets.bottom ${insets.bottom}\nStatusBar.currentHeight ${StatusBar.currentHeight ?? 'n/a'}  window.height ${height}`}
      </Text>
    </View>
  );
}
