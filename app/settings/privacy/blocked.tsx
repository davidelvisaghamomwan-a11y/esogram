/**
 * Blocking settings — /settings/privacy/blocked
 *
 * Deep link: instaclone://settings/privacy/blocked
 *
 * Sub-links:
 *   /settings/blocked       the Blocked Accounts list
 *   /settings/restricted    softer than a block
 *   /settings/muted         softest
 *   /settings/comments      hidden words
 *
 * Two defaults:
 *   - Block + Unfollow by default: the checkbox in the Block alert starts on.
 *   - Hide blocked comments: their comments vanish from my posts, including
 *     comments that arrived before the block.
 */
import { useBlockedStore } from '@/store/blockedStore';
import { useProfileStore } from '@/store/profileStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useNotificationStore } from '@/store/notificationStore';
import {
  SectionHeader,
  SettingsGroup,
  SettingsNote,
  SettingsRow,
  SettingsScreen,
  SettingsToggleRow,
} from '@/components/settings/ui';
import { go } from '@/utils/navigation';

export default function BlockingSettingsScreen() {
  const blockUnfollowByDefault = useBlockedStore((state) => state.blockAndUnfollowByDefault);
  const hideBlockedComments = useBlockedStore((state) => state.hideBlockedComments);
  const setBlockUnfollowByDefault = useBlockedStore((state) => state.setBlockAndUnfollowDefault);
  const setHideBlockedComments = useBlockedStore((state) => state.setHideBlockedComments);

  const blocked = useProfileStore((state) => state.blocked);
  const restricted = useSettingsStore((state) => state.restricted);
  const muted = useNotificationStore((state) => state.mutedUsers);
  const keywords = useSettingsStore((state) => state.commentKeywords);

  return (
    <SettingsScreen title="Blocking">
      <SettingsGroup footer="The person is not told. They only see the same page as a deleted account.">
        <SettingsToggleRow
          title="Block + Unfollow by default"
          subtitle="The Block alert starts with this checkbox on."
          icon="ban-outline"
          value={blockUnfollowByDefault}
          onChange={setBlockUnfollowByDefault}
        />
        <SettingsToggleRow
          title="Hide blocked comments automatically"
          subtitle="Comments from blocked accounts are hidden on your posts."
          icon="chatbox-ellipses-outline"
          value={hideBlockedComments}
          onChange={setHideBlockedComments}
        />
      </SettingsGroup>

      <SectionHeader title="Manage lists" />
      <SettingsGroup>
        <SettingsRow
          title="Blocked Accounts"
          subtitle="They cannot find or message you."
          icon="ban-outline"
          value={`${blocked.length}`}
          onPress={() => go('/settings/blocked')}
        />
        <SettingsRow
          title="Restricted Accounts"
          subtitle="Their comments wait for approval; DMs go to requests."
          icon="alert-circle-outline"
          value={`${restricted.length}`}
          onPress={() => go('/settings/restricted')}
        />
        <SettingsRow
          title="Muted Accounts"
          subtitle="You just do not see their posts."
          icon="notifications-off-outline"
          value={`${muted.length}`}
          onPress={() => go('/settings/muted')}
        />
        <SettingsRow
          title="Hidden Words"
          subtitle="Comments with these words are hidden."
          icon="text-outline"
          value={`${keywords.length}`}
          onPress={() => go('/settings/comments')}
        />
      </SettingsGroup>

      <SettingsNote
        text="Blocked: cannot see anything, cannot DM, cannot follow. Restricted: can see public posts; comments need approval. Muted: can see posts, you just do not see theirs in your feed. Private is not a block: they can ask to follow."
        icon="shield-outline"
      />
      <SettingsNote text="Blocking is private. The person won't be notified." icon="lock-closed-outline" />
    </SettingsScreen>
  );
}
