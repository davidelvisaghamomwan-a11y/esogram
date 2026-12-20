import { characterCount, truncateCharacters } from '@/lib/textLimits';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '@/lib/theme';
import { hashtagRoute, mentionRoute, parseCaption } from '@/lib/postText';
import { useProfileStore } from '@/store/profileStore';
import { VerifiedInline } from '@/components/verified/VerifiedBadge';
import { ListRow, Sheet } from '@/components/profile/ui';
import * as Clipboard from 'expo-clipboard';
import { useNotificationStore } from '@/store/notificationStore';
import { fonts2026 } from '@/src/theme/fonts2026';
import { partialProfileFromAuthor, usePrefetchProfile } from '@/lib/profileQueries';

type Props = {
  username: string;
  isVerified?: boolean;
  caption: string;
  tags: string[];
  moreLabel?: string;
  onOpenProfile: () => void;
  onReport?: () => void;
};

/**
 * Username, caption, blue hashtags and mentions, and "more".
 *
 * The caption is clamped to two lines. "… more" appears only when the text is
 * longer than two lines, which is checked with `onTextLayout` so a short
 * caption never gets a useless link. A hashtag or a mention opens its own
 * screen; the username opens the profile.
 */
export function PostCaption({
  username,
  isVerified = false,
  caption,
  tags,
  moreLabel = 'more',
  onOpenProfile,
  onReport,
}: Props) {
  const theme = useTheme();
  const router = useRouter();
  const users = useProfileStore((state) => state.users);
  const authorVerified = Boolean(isVerified || users[username]?.isVerified);
  const prefetchProfile = usePrefetchProfile();
  const authorProfile = partialProfileFromAuthor({
    userId: users[username]?.id,
    username,
    displayName: users[username]?.displayName,
    avatar: users[username]?.avatar,
    isVerified: authorVerified,
  });
  const [expanded, setExpanded] = useState(false);
  const [clamped, setClamped] = useState(false);
  const [actionsOpen, setActionsOpen] = useState(false);

  // Tags live in their own column on the Worker; keep them visible in the text.
  const extraTags = tags
    .filter((tag) => !caption.toLowerCase().includes(`#${tag.toLowerCase()}`))
    .map((tag) => (tag.startsWith('#') ? tag : `#${tag}`))
    .join(' ');
  const text = extraTags ? `${caption} ${extraTags}` : caption;
  const truncated = characterCount(text) > 100;
  const segments = parseCaption(expanded ? text : truncateCharacters(text, 100));

  const mention = segments.find((segment) => segment.type === 'mention');
  const hashtag = segments.find((segment) => segment.type === 'hashtag');
  const copy = async (value: string) => {
    try { await Clipboard.setStringAsync(value); useNotificationStore.getState().flash('Copied'); }
    catch { useNotificationStore.getState().flash('Could not copy'); }
    setActionsOpen(false);
  };
  return (<>
    <Text
      style={[styles.caption, { color: theme.text }]}
      onLongPress={() => setActionsOpen(true)}
      numberOfLines={expanded ? undefined : 2}
      onTextLayout={(event) => {
        if (!expanded && event.nativeEvent.lines.length > 2) setClamped(true);
      }}>
      <Text
        style={styles.username}
        onPress={onOpenProfile}
        onPressIn={() => prefetchProfile(authorProfile)}
        suppressHighlighting>
        {username}
      </Text>
      <VerifiedInline username={username} isVerified={authorVerified} size={12} />{' '}
      {segments.map((segment) => {
        if (segment.type === 'text') return segment.value;
        const isTag = segment.type === 'hashtag';
        return (
          <Text
            key={segment.key}
            style={{ color: theme.accent, fontFamily: fonts2026.body, fontWeight: '700' }}
            onPress={() =>
              router.push(
                (isTag
                  ? hashtagRoute(segment.value)
                  : mentionRoute(segment.value)) as never
              )
            }
            suppressHighlighting>
            {isTag ? `#${segment.value}` : `@${segment.value}`}
          </Text>
        );
      })}
    </Text>
      {(clamped || truncated) ? (
        <Text style={{ color: theme.textMuted }} accessibilityRole="button" onPress={() => setExpanded((value) => !value)}>
          {expanded ? 'Show less' : `...${moreLabel}`}
        </Text>
      ) : null}
    <Sheet visible={actionsOpen} onClose={() => setActionsOpen(false)} title="Caption">
      <ListRow title="Copy Caption" onPress={() => void copy(caption)} />
      {mention ? <ListRow title="Copy Mention Link" onPress={() => void copy(`https://esogram.com${mentionRoute(mention.value)}`)} /> : null}
      {hashtag ? <ListRow title="Copy Hashtag Link" onPress={() => void copy(`https://esogram.com${hashtagRoute(hashtag.value)}`)} /> : null}
      {onReport ? <ListRow title="Report" onPress={() => { setActionsOpen(false); onReport(); }} /> : null}
    </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  caption: {
    fontSize: 14,
    lineHeight: 19,
    paddingHorizontal: 12,
    marginTop: 4,
  },
  username: {
    fontFamily: fonts2026.sansBold,
  },
});
