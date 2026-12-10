/**
 * Notes settings — /settings/notes
 *   instaclone://settings/notes (fallback settings path)
 *
 * Show the row, choose who can reply, mute people, and clear hidden state.
 */
import { useMemo, useState } from 'react';
import { useNotesStore } from '@/store/notesStore';
import { useProfileStore } from '@/store/profileStore';
import {
  SectionHeader,
  SettingsEmpty,
  SettingsGroup,
  SettingsInlineButton,
  SettingsNote,
  SettingsPickerRow,
  SettingsScreen,
  SettingsSearchField,
  SettingsToggleRow,
  SettingsUserRow,
} from '@/components/settings/ui';
import { Notice, useNotice } from '@/components/profile/ui';

const REPLY_OPTIONS = [
  { value: 'everyone', label: 'Everyone' },
  { value: 'followers', label: 'Followers' },
  { value: 'off', label: 'Off' },
];

export default function NotesSettingsScreen() {
  const users = useProfileStore((state) => state.users);
  const me = useProfileStore((state) => state.me);
  const muted = useNotesStore((state) => state.muted);
  const toggleMuted = useNotesStore((state) => state.toggleMuted);
  const showInInbox = useNotesStore((state) => state.showInInbox);
  const setShowInInbox = useNotesStore((state) => state.setShowInInbox);
  const hidden = useNotesStore((state) => state.hidden);
  const setHidden = useNotesStore((state) => state.setHidden);
  const allowReplies = useNotesStore((state) => state.allowReplies);
  const setAllowReplies = useNotesStore((state) => state.setAllowReplies);
  const [query, setQuery] = useState('');
  const { notice, show } = useNotice();

  const candidates = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return Object.keys(users).filter(
      (username) =>
        username !== me &&
        (!needle || username.toLowerCase().includes(needle) || (users[username]?.displayName ?? '').toLowerCase().includes(needle))
    );
  }, [me, query, users]);

  return (
    <SettingsScreen title="Notes">
      <SectionHeader title="Notes row" />
      <SettingsGroup footer="The row sits above your messages. Your note is always first.">
        <SettingsToggleRow
          title="Show Notes in DM Inbox"
          subtitle="A row of thought bubbles at the top"
          icon="chatbubble-ellipses-outline"
          value={showInInbox}
          onChange={setShowInInbox}
        />
        <SettingsToggleRow
          title="Hide all notes"
          subtitle={hidden ? 'Notes stay hidden until you turn this off' : 'Notes are visible'}
          icon="eye-off-outline"
          value={hidden}
          onChange={setHidden}
        />
        <SettingsPickerRow
          title="Allow replies to my notes"
          subtitle="Who can reply from your note"
          icon="chatbubble-outline"
          value={allowReplies}
          options={REPLY_OPTIONS}
          onChange={(value) => setAllowReplies(value as typeof allowReplies)}
        />
      </SettingsGroup>

      <SectionHeader title="Muted people" />
      <SettingsSearchField
        value={query}
        onChangeText={setQuery}
        placeholder="Search people"
      />
      <SettingsGroup footer="A muted person's note is hidden from your Notes row. Their chat is unchanged.">
        {muted.length === 0 ? (
          <SettingsEmpty text="No one is muted." icon="notifications-off-outline" />
        ) : (
          muted.map((username) => (
            <SettingsUserRow
              key={username}
              avatar={users[username]?.avatar}
              username={username}
              name={users[username]?.displayName}
              right={
                <SettingsInlineButton
                  label="Unmute"
                  onPress={() => {
                    toggleMuted(username);
                    show(`@${username} unmuted`);
                  }}
                />
              }
            />
          ))
        )}
      </SettingsGroup>

      <SectionHeader title="Mute someone new" />
      <SettingsGroup>
        {candidates.slice(0, 12).map((username) => (
          <SettingsUserRow
            key={username}
            avatar={users[username]?.avatar}
            username={username}
            name={users[username]?.displayName}
            right={
              <SettingsInlineButton
                label={muted.includes(username) ? 'Unmute' : 'Mute'}
                onPress={() => {
                  toggleMuted(username);
                  show(`@${username} ${muted.includes(username) ? 'unmuted' : 'muted'}`);
                }}
              />
            }
          />
        ))}
      </SettingsGroup>

      <SettingsNote
        icon="time-outline"
        text="A note lasts 24 hours. Expiry is silent. When someone replies to your note, you may get one notification."
      />
      <Notice message={notice} />
    </SettingsScreen>
  );
}

