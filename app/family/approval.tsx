/**
 * Parent approval — /family/approval?teen=
 *
 * screens.md, "Parent Approval Interstitial": a parent approves or declines a
 * request from the supervised teen, for example a first post.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '@/components/ui/Button';
import { BORDER, RADIUS, SPACE } from '@/lib/design';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';
import { go, goBack } from '@/utils/navigation';

export default function FamilyApprovalScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ teen?: string }>();
  const teen = typeof params.teen === 'string' && params.teen ? params.teen : 'alex_teen22';
  const [answer, setAnswer] = useState<'approve' | 'decline' | null>(null);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['bottom']}>
      <View style={styles.topBar}>
        <Pressable
          onPress={() => goBack('/family')}
          accessibilityRole="button"
          accessibilityLabel="Close"
          style={styles.close}>
          <Ionicons name="close" size={26} color={theme.text} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.avatar, { backgroundColor: theme.accentSoft }]}>
          <Text style={[type.h2, { color: theme.accent }]}>{teen.slice(0, 1).toUpperCase()}</Text>
        </View>
        <Text style={[type.h2, { color: theme.text, textAlign: 'center' }]}>
          {`Review @${teen}'s request`}
        </Text>
        <Text style={[type.body, { color: theme.textMuted, textAlign: 'center' }]}>
          @{teen} wants to publish their first post.
        </Text>

        <View style={[styles.preview, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={[styles.thumb, { backgroundColor: theme.surfaceAlt }]}>
            <Ionicons name="image-outline" size={34} color={theme.textMuted} />
          </View>
          <View style={styles.previewBody}>
            <Text style={[type.bodyStrong, { color: theme.text }]}>First post! 🎉</Text>
            <Text style={[type.caption, { color: theme.textMuted }]}>
              Once approved, this post will be visible to their followers.
            </Text>
          </View>
        </View>

        {answer ? (
          <View style={[styles.result, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}>
            <Ionicons
              name={answer === 'approve' ? 'checkmark-circle' : 'close-circle'}
              size={22}
              color={answer === 'approve' ? theme.success : theme.danger}
            />
            <Text style={[type.body, { color: theme.text, textAlign: 'center' }]}>
              {answer === 'approve'
                ? `Approved. @${teen}'s post can be shared.`
                : `Declined. @${teen}'s post stays unpublished.`}
            </Text>
            <Button label="Done" variant="secondary" onPress={() => goBack('/family')} />
          </View>
        ) : (
          <>
            <Button label="Approve" fullWidth onPress={() => setAnswer('approve')} />
            <Button
              label="Decline"
              variant="secondary"
              fullWidth
              onPress={() => setAnswer('decline')}
            />
            <Button
              label="Learn more about this setting"
              variant="ghost"
              fullWidth
              onPress={() => go('/family/learn')}
            />
          </>
        )}

        <Text style={[type.caption, { color: theme.textMuted, textAlign: 'center' }]}>
          You can change approval settings anytime in Family Center.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  topBar: { flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: SPACE.sm },
  close: {
    width: SPACE.giant,
    height: SPACE.giant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: { padding: SPACE.lg, gap: SPACE.md, alignItems: 'stretch', paddingBottom: SPACE.xxl },
  avatar: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  preview: {
    flexDirection: 'row',
    gap: SPACE.md,
    padding: SPACE.md,
    borderRadius: RADIUS.md,
    borderWidth: BORDER.hairline,
    alignItems: 'center',
  },
  thumb: {
    width: 64,
    height: 64,
    borderRadius: RADIUS.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewBody: { flex: 1, gap: SPACE.xxs },
  result: {
    alignItems: 'center',
    gap: SPACE.md,
    padding: SPACE.lg,
    borderRadius: RADIUS.md,
    borderWidth: BORDER.hairline,
  },
});
