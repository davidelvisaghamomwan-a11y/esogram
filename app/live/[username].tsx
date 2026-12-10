/**
 * Live — /live/:username
 *
 * The destination of an "is live" notification and its Watch button. The app
 * has no streaming backend yet, so the page shows the ended state: the host,
 * the LIVE badge and the two things a viewer wants next (the profile and live
 * notifications). No dead controls: both buttons open a real screen.
 */
import { Ionicons } from '@expo/vector-icons';
import { ImageBackground, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { toImageSource } from '@/lib/feed';
import { useProfileStore } from '@/store/profileStore';
import { go, goBack } from '@/utils/navigation';

export default function LiveScreen() {
  const { username: raw } = useLocalSearchParams<{ username?: string }>();
  const username = typeof raw === 'string' ? raw : '';
  const user = useProfileStore((state) => state.users[username]);

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      <ImageBackground
        source={toImageSource(user?.avatar ?? '')}
        style={styles.background}
        imageStyle={styles.backgroundImage}
        blurRadius={18}>
        <View style={styles.scrim} />
        <SafeAreaView style={styles.content} edges={['top', 'bottom']}>
          <View style={styles.topBar}>
            <Pressable
              onPress={() => goBack('/notifications')}
              style={styles.iconButton}
              accessibilityRole="button"
              accessibilityLabel="Back">
              <Ionicons name="chevron-back" size={28} color="#FFFFFF" />
            </Pressable>
            <View style={styles.liveBadge}>
              <View style={styles.liveDot} />
              <Text style={styles.liveText}>LIVE</Text>
            </View>
            <View style={styles.iconButton} />
          </View>

          <View style={styles.center}>
            <ImageBackground
              source={toImageSource(user?.avatar ?? '')}
              style={styles.avatar}
              imageStyle={styles.avatarImage}
            />
            <Text style={styles.username}>@{username || 'someone'}</Text>
            <Text style={styles.title}>This live has ended</Text>
            <Text style={styles.body}>
              The host stopped streaming. Follow them to catch the next one.
            </Text>
          </View>

          <View style={styles.actions}>
            <Pressable
              onPress={() => go(`/profile/${username}`)}
              style={styles.primary}
              accessibilityRole="button"
              accessibilityLabel={`Open ${username}'s profile`}>
              <Text style={styles.primaryText}>View profile</Text>
            </Pressable>
            <Pressable
              onPress={() => go('/settings/notifications')}
              style={styles.secondary}
              accessibilityRole="button"
              accessibilityLabel="Turn on live notifications">
              <Ionicons name="notifications-outline" size={18} color="#FFFFFF" />
              <Text style={styles.secondaryText}>Live notifications</Text>
            </Pressable>
            <Pressable
              onPress={() => go('/notifications')}
              style={styles.link}
              accessibilityRole="button"
              accessibilityLabel="Back to notifications">
              <Text style={styles.linkText}>Back to notifications</Text>
            </Pressable>
          </View>
        </SafeAreaView>
      </ImageBackground>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000000' },
  background: { flex: 1 },
  backgroundImage: { resizeMode: 'cover', opacity: 0.4 },
  scrim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.55)' },
  content: { flex: 1, justifyContent: 'space-between' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
    minHeight: 48,
  },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  liveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#ED4956',
    borderRadius: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#FFFFFF' },
  liveText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
  center: { alignItems: 'center', paddingHorizontal: 32, gap: 10 },
  avatar: { width: 104, height: 104, marginBottom: 8 },
  avatarImage: { borderRadius: 52, resizeMode: 'cover' },
  username: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  title: { color: '#FFFFFF', fontSize: 22, fontWeight: '700', textAlign: 'center' },
  body: { color: '#D3D3D3', fontSize: 14, textAlign: 'center', lineHeight: 19 },
  actions: { gap: 10, paddingHorizontal: 24, paddingBottom: 12 },
  primary: {
    minHeight: 46,
    borderRadius: 8,
    backgroundColor: '#0095F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  secondary: {
    minHeight: 46,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.35)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  secondaryText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
  link: { alignItems: 'center', paddingVertical: 8 },
  linkText: { color: '#A8A8A8', fontSize: 13 },
});
