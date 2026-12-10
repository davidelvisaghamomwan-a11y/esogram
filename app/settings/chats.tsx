/**
 * Chat organisation settings — instaclone://settings/chats
 * https://instaclone.app/settings/chats
 *
 * Four switches and three clear buttons. Nothing here deletes a message: it
 * only changes where a chat is kept, and how loud it is.
 */
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/lib/theme';
import {
  SectionHeader,
  SettingsGroup,
  SettingsNote,
  SettingsScreen,
  SettingsToggleRow,
} from '@/components/settings/ui';
import { ListRow, Notice, useNotice } from '@/components/profile/ui';
import { useDmStore } from '@/store/dmStore';
import { useOrganizeActions, useOrganizedThreads } from '@/store/chatOrganizeStore';
import { MAX_PINNED } from '@/data/mockOrganize';
import { useLayout } from '@/lib/layout';
import { go } from '@/utils/navigation';
import { confirm } from '@/utils/confirm';

export default function ChatSettingsScreen() {
  const theme = useTheme();
  const { safeBottom } = useLayout();
  const settings = useDmStore((state) => state.settings);
  const setSettings = useDmStore((state) => state.setSettings);
  const { pinned, archived, muted } = useOrganizedThreads();
  const organize = useOrganizeActions();
  const { notice, show } = useNotice();

  return (
    <SettingsScreen title="Chats">
      <SectionHeader title="Organise" />
      <SettingsGroup footer="A pinned chat stays at the top of the inbox, in the order you pinned it. Three is the limit.">
        <SettingsToggleRow
          title="Show pinned chats"
          subtitle={`A Pinned section at the top of the inbox (${pinned.length}/${MAX_PINNED}).`}
          icon="pin-outline"
          value={settings.showPinned}
          onChange={(value) => setSettings({ showPinned: value })}
        />
        <SettingsToggleRow
          title="Show archived chats"
          subtitle="The Archived row at the bottom of the inbox."
          icon="archive-outline"
          value={settings.showArchived}
          onChange={(value) => setSettings({ showArchived: value })}
        />
        <SettingsToggleRow
          title="Keep chats archived"
          subtitle="A new message does not move an archived chat back to the inbox."
          icon="lock-closed-outline"
          value={settings.keepArchived}
          onChange={(value) => setSettings({ keepArchived: value })}
        />
        <SettingsToggleRow
          title="Mute notifications for archived"
          subtitle="Archived chats send no push, sound or vibration."
          icon="notifications-off-outline"
          value={settings.muteArchived}
          onChange={(value) => setSettings({ muteArchived: value })}
        />
      </SettingsGroup>

      <SectionHeader title="Your chats" />
      <SettingsGroup>
        <ListRow
          title="Pinned chats"
          subtitle={`${pinned.length} of ${MAX_PINNED} used`}
          icon="pin-outline"
          onPress={() => go('/direct/pinned')}
        />
        <ListRow
          title="Archived chats"
          subtitle={`${archived.length} hidden from the inbox`}
          icon="archive-outline"
          onPress={() => go('/direct/archived')}
        />
        <ListRow
          title="Muted chats"
          subtitle={`${muted.length} quiet, still in the inbox`}
          icon="notifications-off-outline"
          onPress={() => go('/direct/muted')}
        />
      </SettingsGroup>

      <SectionHeader title="Clear" />
      <SettingsGroup>
        <ListRow
          title="Clear all archived"
          subtitle="Unarchive every chat. Nothing is deleted."
          destructive
          icon="archive-outline"
          onPress={async () => {
            if (archived.length === 0) {
              show('Nothing archived');
              return;
            }
            const ok = await confirm({
              title: 'Clear all archived?',
              message: `${archived.length} chats return to the inbox. Their messages stay.`,
              confirmLabel: 'Clear',
              destructive: true,
            });
            if (!ok) return;
            organize.unarchiveAll();
            show('Archived cleared');
          }}
        />
        <ListRow
          title="Unpin all"
          subtitle="Empty the Pinned section."
          destructive
          icon="pin-outline"
          onPress={async () => {
            if (pinned.length === 0) {
              show('Nothing pinned');
              return;
            }
            const ok = await confirm({
              title: 'Unpin every chat?',
              message: 'The chats stay in the inbox, sorted by their last message.',
              confirmLabel: 'Unpin all',
              destructive: true,
            });
            if (!ok) return;
            organize.unpinAll();
            show('All unpinned');
          }}
        />
        <ListRow
          title="Unmute all"
          subtitle="Push and blue counts come back for every chat."
          destructive
          icon="notifications-outline"
          onPress={async () => {
            if (muted.length === 0) {
              show('Nothing muted');
              return;
            }
            const ok = await confirm({
              title: 'Unmute every chat?',
              message: 'Notifications and blue counts come back for these chats.',
              confirmLabel: 'Unmute all',
            });
            if (!ok) return;
            organize.unmuteAll();
            show('All unmuted');
          }}
        />
      </SettingsGroup>

      <SettingsNote
        text="Archived chats keep their messages. A new message in an archived chat stays archived while “Keep chats archived” is on."
        icon="information-circle-outline"
      />
      <View style={[styles.footnote, { paddingBottom: safeBottom + 20 }]}>
        <Text style={[styles.footnoteText, { color: theme.textMuted }]}>
          Muting a chat is not the same as blocking a person. Blocking lives in Privacy → Blocked.
        </Text>
        <Ionicons name="ban-outline" size={16} color={theme.textMuted} />
      </View>
      <Notice message={notice} />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  footnote: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingTop: 12 },
  footnoteText: { flex: 1, fontSize: 11, lineHeight: 16 },
});
