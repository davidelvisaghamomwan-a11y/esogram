/**
 * Horizon launcher — /vr/launch?worldId=
 *
 * screens.md, "Horizon Worlds Launcher", "Horizon App Launcher" and "Horizon
 * Web Link Handler": a transparent screen that reads the world id from the
 * link and closes itself. No Horizon app exists here; it opens the stub world
 * page in this app instead.
 */
import { useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { goReplace } from '@/utils/navigation';

const WORLD = /^[0-9]{6,20}$/;

export default function VrLaunchScreen() {
  const params = useLocalSearchParams<{ worldId?: string; url?: string }>();
  const worldId = typeof params.worldId === 'string' ? params.worldId : '';
  const url = typeof params.url === 'string' ? params.url : '';
  const fromUrl = url.match(/worlds\/([0-9]{6,20})/)?.[1] ?? '';
  const target = WORLD.test(worldId) ? worldId : WORLD.test(fromUrl) ? fromUrl : '';

  useEffect(() => {
    const timer = setTimeout(() => {
      goReplace(target ? `/vr/${target}` : '/vr/demo');
    }, 250);
    return () => clearTimeout(timer);
  }, [target]);

  return <View style={styles.screen} />;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
});
