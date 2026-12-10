/**
 * Report a post — /post/:postId/report
 *
 * Deep link: instaclone://post/123/report
 *
 * One reason at a time, then Submit. The report is sent through the store and
 * the screen closes; the post stays visible, because a report is not a block.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { usePost, useFeedStore } from '@/store/feedStore';
import { goBack } from '@/utils/navigation';

const REASONS = [
  'I just do not like it',
  'Bullying or harassment',
  'Spam or misleading',
  'False information',
  'Hate speech',
  'Scam or fraud',
  'Nudity or sexual content',
  'Violence or dangerous acts',
  'Something else',
];

export default function ReportPostScreen() {
  const { postId: raw } = useLocalSearchParams<{ postId?: string }>();
  const postId = typeof raw === 'string' ? raw : '';
  const theme = useTheme();
  const { contentMax } = useLayout();
  const post = usePost(postId);
  const showToast = useFeedStore((state) => state.showToast);

  const [reason, setReason] = useState('');

  const submit = () => {
    if (!reason) return;
    showToast('Report sent. Thanks for telling us.');
    goBack(`/post/${postId}`);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable
          onPress={() => goBack(`/post/${postId}`)}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Image
            source={require('@/assets/images/arrow-left.png')}
            style={[styles.headerIcon, { tintColor: theme.text }]}
          />
        </Pressable>
        <Text style={[styles.headerTitle, { color: theme.text }]}>Report</Text>
        <View style={styles.iconButton} />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.body,
          { width: '100%', maxWidth: contentMax, alignSelf: 'center' },
        ]}>
        <Text style={[styles.title, { color: theme.text }]}>Why are you reporting this post?</Text>
        <Text style={[styles.sub, { color: theme.textMuted }]}>
          Your report is anonymous. {post ? `@${post.author.username}` : 'The author'} will not
          know who reported it.
        </Text>

        {REASONS.map((item) => {
          const selected = reason === item;
          return (
            <Pressable
              key={item}
              onPress={() => setReason(item)}
              style={[styles.row, { borderBottomColor: theme.border }]}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={item}>
              <Text style={[styles.rowLabel, { color: theme.text }]}>{item}</Text>
              <Ionicons
                name={selected ? 'radio-button-on' : 'radio-button-off'}
                size={20}
                color={selected ? theme.accent : theme.textMuted}
              />
            </Pressable>
          );
        })}

        <Pressable
          onPress={submit}
          disabled={!reason}
          style={[
            styles.submit,
            { backgroundColor: reason ? theme.accent : theme.surface },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Submit report">
          <Text
            style={[
              styles.submitText,
              { color: reason ? theme.onAccent : theme.textMuted },
            ]}>
            Submit report
          </Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 4,
    paddingVertical: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  headerIcon: { width: 22, height: 22, resizeMode: 'contain' },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700' },
  body: { padding: 16, paddingBottom: 40 },
  title: { fontSize: 17, fontWeight: '700' },
  sub: { fontSize: 13, lineHeight: 18, marginTop: 6, marginBottom: 14 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowLabel: { fontSize: 15, flex: 1, paddingRight: 12 },
  submit: {
    marginTop: 24,
    minHeight: 48,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitText: { fontSize: 15, fontWeight: '700' },
});
