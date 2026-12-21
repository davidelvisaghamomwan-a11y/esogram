/**
 * Blocking settings — /settings/privacy/blocked
 *
 * Deep link: esogram://settings/privacy/blocked
 *
 * Two defaults used by the Block action. The Blocked, Restricted, Muted and
 * Hidden Words lists each have their own row in Settings and activity.
 */
import { useBlockedStore } from '@/store/blockedStore';
import {
  SettingsGroup,
  SettingsNote,
  SettingsScreen,
  SettingsToggleRow,
} from '@/components/settings/ui';

export default function BlockingSettingsScreen() {
  const blockUnfollowByDefault = useBlockedStore((state) => state.blockAndUnfollowByDefault);
  const hideBlockedComments = useBlockedStore((state) => state.hideBlockedComments);
  const setBlockUnfollowByDefault = useBlockedStore((state) => state.setBlockAndUnfollowDefault);
  const setHideBlockedComments = useBlockedStore((state) => state.setHideBlockedComments);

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
      <SettingsNote
        text="Blocked, Restricted, Muted and Hidden Words lists are in Settings and activity."
        icon="shield-outline"
      />
      <SettingsNote text="Blocking is private. The person won't be notified." icon="lock-closed-outline" />
    </SettingsScreen>
  );
}
