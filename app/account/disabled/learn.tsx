/**
 * Learn more — /account/disabled/learn
 *
 * Deep links:
 *   instaclone://account/disabled/learn
 *   https://instaclone.app/account/disabled/learn
 *
 * Four short articles open the Help Center in the browser. The page ends with
 * the one action that can change the account state: Request a Review.
 */
import { Ionicons } from '@expo/vector-icons';
import { Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  COMMUNITY_GUIDELINES_URL,
  DISABLED_ARTICLES,
  DISABLED_HELP_URL,
} from '@/data/mockDisabled';
import {
  ActionButton,
  BodyText,
  DISABLED,
  DisabledHeader,
  DisabledPage,
  PageTitle,
  TextLink,
} from '@/components/disabled/ui';
import { go } from '@/utils/navigation';

const ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  guidelines: 'document-text-outline',
  reasons: 'alert-circle-outline',
  avoid: 'shield-checkmark-outline',
  data: 'server-outline',
};

export default function DisabledLearnScreen() {
  const open = async (url: string) => {
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert('Could not open the article', 'Check your connection and try again.');
    }
  };

  return (
    <DisabledPage>
      <DisabledHeader title="Learn more" onBack={() => go('/account/disabled')} />

      <View style={styles.hero}>
        <View style={styles.heroIcon}>
          <Ionicons name="book-outline" size={34} color={DISABLED.muted} />
        </View>
        <PageTitle>Why accounts get disabled</PageTitle>
        <BodyText>
          We remove accounts that break the Community Guidelines. The rules apply to everyone,
          in every country.
        </BodyText>
      </View>

      <View style={styles.list}>
        {DISABLED_ARTICLES.map((article, index) => (
          <Pressable
            key={article.id}
            onPress={() =>
              void open(article.id === 'guidelines' ? COMMUNITY_GUIDELINES_URL : article.url)
            }
            style={({ pressed }) => [
              styles.row,
              index < DISABLED_ARTICLES.length - 1 && styles.rowBorder,
              pressed && styles.rowPressed,
            ]}
            accessibilityRole="link"
            accessibilityLabel={`${article.title}. ${article.description}`}>
            <View style={styles.rowIcon}>
              <Ionicons
                name={ICONS[article.icon] ?? 'document-text-outline'}
                size={21}
                color={DISABLED.text}
              />
            </View>
            <View style={styles.rowText}>
              <Text style={styles.rowTitle}>{article.title}</Text>
              <Text style={styles.rowBody}>{article.description}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={DISABLED.secondary} />
          </Pressable>
        ))}
      </View>

      <View style={styles.note}>
        <Ionicons name="information-circle-outline" size={18} color={DISABLED.secondary} />
        <Text style={styles.noteText}>
          A disabled account stays disabled while a review is open. Do not create a new account to
          get around the decision.
        </Text>
      </View>

      <ActionButton
        label="Request a Review"
        icon="mail-outline"
        onPress={() => go('/account/disabled/appeal')}
      />
      <View style={styles.help}>
        <TextLink label="Help Center" onPress={() => void open(DISABLED_HELP_URL)} />
      </View>
    </DisabledPage>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: 12, paddingTop: 8, paddingBottom: 4 },
  heroIcon: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: DISABLED.greyBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: {
    width: '100%',
    borderWidth: 1,
    borderColor: DISABLED.border,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: DISABLED.background,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 14,
    minHeight: 70,
  },
  rowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: DISABLED.border },
  rowPressed: { backgroundColor: '#FAFAFA' },
  rowIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: DISABLED.greyBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { color: DISABLED.text, fontSize: 15, fontWeight: '600' },
  rowBody: { color: DISABLED.secondary, fontSize: 12, lineHeight: 17 },
  note: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: DISABLED.greyBg,
    borderRadius: 10,
    padding: 12,
  },
  noteText: { flex: 1, color: DISABLED.secondary, fontSize: 12, lineHeight: 17 },
  help: { alignItems: 'center' },
});
