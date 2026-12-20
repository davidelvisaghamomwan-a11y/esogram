/**
 * Tag chips on a photo. A single tap on the photo shows them; a second tap
 * hides them. Each chip opens the tagged profile.
 *
 * The API can send an x/y point per tag. When it does not, the chip gets a safe
 * spot from its index (`tagPosition`), so a demo post still looks placed.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { router } from 'expo-router';
import { tagPosition } from '@/lib/mockFeedPhoto';
import type { Tag } from '@/lib/mockTags';
import { useProfileViewer } from '@/components/profile/ProfileViewerContext';

export function PhotoTags({
  usernames,
  tags = [],
  visible,
}: {
  usernames: string[];
  tags?: Tag[];
  visible: boolean;
}) {
  const fade = useRef(new Animated.Value(0)).current;
  const profileViewer = useProfileViewer();

  useEffect(() => {
    Animated.timing(fade, {
      toValue: visible ? 1 : 0,
      duration: 160,
      useNativeDriver: true,
    }).start();
  }, [fade, visible]);

  // A saved tag has a real x/y point. A name without one gets a safe demo spot.
  if (tags.length) {
    return (
      <>
        {tags.map((tag) => (
          <Animated.View
            key={tag.id}
            pointerEvents={visible ? 'auto' : 'none'}
            style={[
              styles.chipWrap,
              { left: `${tag.x * 100}%` as `${number}%`, top: `${tag.y * 100}%` as `${number}%` },
              { opacity: fade },
            ]}>
            <Pressable
              onPress={() => {
                if (!profileViewer.active) router.push(`/profile/${tag.username}` as never);
              }}
              style={styles.chip}
              accessibilityRole="button"
              accessibilityLabel={`Open ${tag.username} profile`}>
              <Ionicons name="person" size={10} color="#FFFFFF" />
              <Text style={styles.text} numberOfLines={1}>
                {tag.username}
              </Text>
            </Pressable>
          </Animated.View>
        ))}
      </>
    );
  }

  if (!usernames.length) return null;

  return (
    <>
      {usernames.map((username, index) => {
        const spot = tagPosition(undefined, index);
        return (
          <Animated.View
            key={username}
            pointerEvents={visible ? 'auto' : 'none'}
            style={[styles.chipWrap, spot, { opacity: fade }]}>
            <Pressable
              onPress={() => {
                if (!profileViewer.active) router.push(`/profile/${username}` as never);
              }}
              style={styles.chip}
              accessibilityRole="button"
              accessibilityLabel={`Open ${username} profile`}>
              <Ionicons name="person" size={10} color="#FFFFFF" />
              <Text style={styles.text} numberOfLines={1}>
                {username}
              </Text>
            </Pressable>
          </Animated.View>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  chipWrap: { position: 'absolute' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.72)',
    maxWidth: 150,
  },
  text: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
});
