/**
 * Post options — /post/:postId/options?own=1&author=
 *
 * screens.md, "Post Options Bottom Sheet (Three-Dot Menu)": the actions behind
 * the three dots on a post. Actions that change another user (unfollow, mute)
 * stop at a notice; the destructive ones ask first.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader } from '@/components/ui/AppHeader';
import { ListRow } from '@/components/ui/ListRow';
import { SPACE } from '@/lib/design';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';
import { go, goBack } from '@/utils/navigation';

export default function PostOptionsScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ postId?: string; own?: string; author?: string }>();
  const postId = typeof params.postId === 'string' && params.postId ? params.postId : 'demo';
  const author = typeof params.author === 'string' && params.author ? params.author : 'adventure.lens';
  const own = params.own === '1';
  const [notice, setNotice] = useState('');

  const done = (message: string) => {
    setNotice(message);
  };

  const copyLink = async () => {
    try {
      await Clipboard.setStringAsync(`https://esogram.app/p/${postId}`);
      done('Link copied');
    } catch {
      done('Could not copy the link.');
    }
  };

  const confirmDelete = () => {
    Alert.alert('Delete this item?', 'This post will be removed from your profile.', [
      { text: 'CANCEL', style: 'cancel' },
      { text: 'DELETE', style: 'destructive', onPress: () => goBack('/profile') },
    ]);
  };

  const confirmUnfollow = () => {
    Alert.alert(`Unfollow @${author}?`, 'Their posts will no longer show in your feed.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Unfollow', style: 'destructive', onPress: () => done(`Unfollowed @${author}.`) },
    ]);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['bottom']}>
      <AppHeader title="Options" />
      <ScrollView contentContainerStyle={styles.content}>
        {own ? (
          <>
            <ListRow title="Edit" icon="create-outline" onPress={() => go(`/create/caption?postId=${postId}`)} />
            <ListRow title="Archive" icon="archive-outline" onPress={() => done('Post archived.')} />
            <ListRow title="Delete" icon="trash-outline" destructive onPress={confirmDelete} />
            <ListRow title="Copy link" icon="link-outline" onPress={() => void copyLink()} />
            <ListRow title="Share to…" icon="share-outline" onPress={() => go(`/post/${postId}/share`)} />
            <ListRow
              title="Turn Off Commenting"
              icon="chatbubble-outline"
              onPress={() => done('Commenting is now off for this post.')}
            />
            <ListRow
              title="Pin to Profile"
              icon="pin-outline"
              onPress={() => done('Post pinned to your profile.')}
            />
          </>
        ) : (
          <>
            <ListRow
              title="Report"
              icon="flag-outline"
              onPress={() => go(`/report/post/${postId}`)}
            />
            <ListRow
              title="Not Interested"
              icon="eye-off-outline"
              onPress={() => done('You will see fewer posts like this.')}
            />
            <ListRow
              title={`Unfollow @${author}`}
              icon="person-remove-outline"
              onPress={confirmUnfollow}
            />
            <ListRow
              title="Mute"
              subtitle="Mute Posts, or Mute Posts and Stories"
              icon="notifications-off-outline"
              onPress={() => done(`Muted @${author}.`)}
            />
            <ListRow title="Copy link" icon="link-outline" onPress={() => void copyLink()} />
            <ListRow title="Share to…" icon="share-outline" onPress={() => go(`/post/${postId}/share`)} />
            <ListRow
              title="About this account"
              icon="information-circle-outline"
              onPress={() => go(`/profile/${author}`)}
            />
          </>
        )}

        <ListRow title="Cancel" onPress={() => goBack('/home')} divider={false} />

        {notice ? (
          <View style={[styles.notice, { backgroundColor: theme.surfaceAlt }]}>
            <Ionicons name="checkmark-circle-outline" size={18} color={theme.success} />
            <Text style={[type.caption, { color: theme.text, flex: 1 }]}>{notice}</Text>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingVertical: SPACE.sm },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.sm,
    margin: SPACE.lg,
    padding: SPACE.md,
    borderRadius: SPACE.sm,
  },
});
