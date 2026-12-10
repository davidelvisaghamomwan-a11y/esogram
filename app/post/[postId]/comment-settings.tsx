/**
 * Comment settings for one post — /post/:postId/comment-settings
 *
 * Deep link: instaclone://post/123/comment-settings
 *
 * Owner only. The sheet shows the gear only when you own the post, and this
 * screen writes the same `commentStore` settings the sheet reads:
 *
 *   Turn Off Commenting    POST /posts/:id/comments/off
 *   Allow Comments From    Everyone / Followers / Nobody
 *   Hide Offensive Comments
 *   Filter Most Reported
 *
 * Every change saves at once, so the sheet behind this screen already shows
 * the new state when you go back.
 */
import { useLocalSearchParams } from 'expo-router';
import { useCommentStore } from '@/store/commentStore';
import { useProfileStore } from '@/store/profileStore';
import type { CommentAudience } from '@/lib/mockComments';
import {
  SectionHeader,
  SettingsChoiceRow,
  SettingsGroup,
  SettingsNote,
  SettingsScreen,
  SettingsToggleRow,
} from '@/components/settings/ui';
import { Notice, useNotice } from '@/components/profile/ui';

const AUDIENCES: { value: CommentAudience; label: string; body: string }[] = [
  { value: 'everyone', label: 'Everyone', body: 'Anyone who can see the post can comment.' },
  { value: 'followers', label: 'Followers', body: 'Only people who follow you can comment.' },
  { value: 'nobody', label: 'Nobody', body: 'The comment list stays, but no new comments.' },
];

export default function CommentSettingsScreen() {
  const { postId: raw } = useLocalSearchParams<{ postId?: string }>();
  const postId = typeof raw === 'string' ? raw : '';
  const me = useProfileStore((state) => state.me);
  const posts = useProfileStore((state) => state.posts);
  const settingsMap = useCommentStore((state) => state.settings);
  const updateSettings = useCommentStore((state) => state.updateSettings);
  const { notice, show } = useNotice();

  const post = posts.find((item) => item.id === postId);
  const settings = settingsMap[postId] ?? {
    disabled: false,
    allowFrom: 'everyone' as CommentAudience,
    hideOffensive: true,
    filterReported: true,
  };
  const isOwner = !post || post.username === me;

  const patch = (next: Parameters<typeof updateSettings>[1], message: string) => {
    updateSettings(postId, next);
    show(message);
  };

  return (
    <SettingsScreen title="Comment settings" subtitle={postId ? `Post ${postId}` : undefined}>
      {!isOwner ? (
        <SettingsNote
          text="Only the author of this post can change these settings."
          icon="lock-closed-outline"
        />
      ) : null}

      <SectionHeader title="Commenting" />
      <SettingsGroup footer="Turning commenting off keeps the comments that are already there. Nobody can add a new one.">
        <SettingsToggleRow
          title="Turn off commenting"
          subtitle={settings.disabled ? 'Off for everyone' : 'Comments are on'}
          icon="chatbubbles-outline"
          value={settings.disabled}
          onChange={(value) =>
            patch({ disabled: value }, value ? 'Commenting is off' : 'Commenting is on')
          }
        />
      </SettingsGroup>

      <SectionHeader title="Allow comments from" />
      <SettingsGroup>
        {AUDIENCES.map((option) => (
          <SettingsChoiceRow
            key={option.value}
            title={option.label}
            subtitle={option.body}
            selected={settings.allowFrom === option.value}
            onPress={() => patch({ allowFrom: option.value }, `Comments from ${option.label.toLowerCase()}`)}
          />
        ))}
      </SettingsGroup>

      <SectionHeader title="Filters" />
      <SettingsGroup footer="A filtered comment is hidden from the list until you approve it. People are not told.">
        <SettingsToggleRow
          title="Hide offensive comments"
          subtitle="Hide comments with words that people often report."
          icon="shield-outline"
          value={settings.hideOffensive}
          onChange={(value) =>
            patch({ hideOffensive: value }, value ? 'Offensive comments hidden' : 'Filter off')
          }
        />
        <SettingsToggleRow
          title="Filter most reported"
          subtitle="Hide comments that were reported on this post."
          icon="flag-outline"
          value={settings.filterReported}
          onChange={(value) =>
            patch({ filterReported: value }, value ? 'Reported comments hidden' : 'Filter off')
          }
        />
      </SettingsGroup>

      <SettingsNote
        text={`Signed in as @${me}. These settings apply to this post only, not to every post.`}
        icon="information-circle-outline"
      />
      <Notice message={notice} />
    </SettingsScreen>
  );
}
