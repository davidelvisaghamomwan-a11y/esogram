import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '@/lib/theme';
import { hashtagRoute, mentionRoute, parseCaption } from '@/lib/postText';
import { useProfileStore } from '@/store/profileStore';
import { VerifiedInline } from '@/components/verified/VerifiedBadge';
import { TranslateText } from '@/components/TranslateText';

type Props = {
  username: string;
  caption: string;
  tags: string[];
  moreLabel?: string;
  onOpenProfile: () => void;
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
  caption,
  tags,
  moreLabel = 'more',
  onOpenProfile,
}: Props) {
  const theme = useTheme();
  const router = useRouter();
  const users = useProfileStore((state) => state.users);
  const authorVerified = Boolean(users[username]?.isVerified);
  const [expanded, setExpanded] = useState(false);
  const [clamped, setClamped] = useState(false);

  // Tags live in their own column on the Worker; keep them visible in the text.
  const extraTags = tags
    .filter((tag) => !caption.toLowerCase().includes(`#${tag.toLowerCase()}`))
    .map((tag) => (tag.startsWith('#') ? tag : `#${tag}`))
    .join(' ');
  const text = extraTags ? `${caption} ${extraTags}` : caption;
  const segments = parseCaption(text);

  return (
    <>
    <Text
      style={[styles.caption, { color: theme.text }]}
      numberOfLines={expanded ? undefined : 2}
      onTextLayout={(event) => {
        if (!expanded && event.nativeEvent.lines.length > 2) setClamped(true);
      }}>
      <Text style={styles.username} onPress={onOpenProfile} suppressHighlighting>
        {username}
      </Text>
      <VerifiedInline username={username} isVerified={authorVerified} size={12} />{' '}
      {segments.map((segment) => {
        if (segment.type === 'text') return segment.value;
        const isTag = segment.type === 'hashtag';
        return (
          <Text
            key={segment.key}
            style={{ color: theme.accent }}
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
      {clamped && !expanded ? (
        <Text style={{ color: theme.textMuted }} onPress={() => setExpanded(true)}>
          {' '}
          … {moreLabel}
        </Text>
      ) : null}
    </Text>
    <TranslateText text={caption} />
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
    fontWeight: '700',
  },
});
