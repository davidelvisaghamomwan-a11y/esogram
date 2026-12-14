/**
 * Story settings — /story/settings (esogram://story/settings).
 *
 * Writes to `useStoryStore.settings`:
 *   Hide story from     (a list of accounts that never see a story)
 *   Close friends       (audience for the Close Friends story)
 *   Allow message replies: Everyone / Followers / Off
 *   Allow sharing
 *   Save to archive     (ON by default)
 *   Save to gallery
 *
 * Close Friends membership is not stored here: this page reads and writes
 * `settingsStore.closeFriends`, the one list that also drives posts, notes and
 * the close-story viewer star.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/Avatar';
import { STORY } from '@/lib/storyTheme';
import { isApiConfigured } from '@/lib/config';
import { loadRemoteSettings, saveSetting } from '@/lib/settingsApi';
import { useProfileStore } from '@/store/profileStore';
import { useStoryStore } from '@/store/storyStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useCloseFriendsStore } from '@/store/closeFriendsStore';
import { Notice, useNotice } from '@/components/profile/ui';
import { go, goBack } from '@/utils/navigation';

export default function StorySettingsScreen() {
  const insets = useSafeAreaInsets();
  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const followingList = useProfileStore((state) => state.following[state.me]);
  const following = followingList ?? [];
  const settings = useStoryStore((state) => state.settings);
  const updateSettings = useStoryStore((state) => state.updateSettings);
  const closeFriends = useSettingsStore((state) => state.closeFriends);
  const hiddenAccounts = useSettingsStore((state) => state.hideStoryFrom);
  const setAudienceMember = useSettingsStore((state) => state.setStoryAudienceMember);
  const { notice, show } = useNotice();
  const [openList, setOpenList] = useState<'hide' | 'close' | null>(null);
  const [sharingReady, setSharingReady] = useState(!isApiConfigured);
  useEffect(() => {
    let active = true;
    if (isApiConfigured) void loadRemoteSettings().then((remote) => {
      if (active && typeof remote?.storyAllowSharing === 'boolean') updateSettings({ allowSharing: remote.storyAllowSharing });
    }).finally(() => { if (active) setSharingReady(true); });
    return () => { active = false; };
  }, [updateSettings]);

  const people = following.length
    ? following
    : Object.keys(users).filter((username) => username !== me);

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={() => goBack('/story/camera')} hitSlop={10} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={STORY.text} />
        </Pressable>
        <Text style={styles.title}>Story settings</Text>
        <View style={{ width: 26 }} />
      </View>

      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 30 }]}>
        <Section title="Sharing">
          <View style={styles.row}>
            <View style={styles.rowText}>
              <Text style={styles.rowTitle}>Allow message replies</Text>
              <Text style={styles.rowHint}>Who can answer a story from the reply bar</Text>
            </View>
          </View>
          <View style={styles.segment}>
            {(['everyone', 'followers', 'off'] as const).map((value) => (
              <Pressable
                key={value}
                onPress={() => updateSettings({ replies: value })}
                style={[styles.segmentButton, settings.replies === value && styles.segmentActive]}
                accessibilityRole="button"
                accessibilityLabel={`Replies ${value}`}
              >
                <Text style={[styles.segmentText, settings.replies === value && styles.segmentTextActive]}>
                  {value === 'everyone' ? 'Everyone' : value === 'followers' ? 'Followers' : 'Off'}
                </Text>
              </Pressable>
            ))}
          </View>
          <ToggleRow
            title="Allow sharing"
            hint="Let people share your story in a message"
            value={settings.allowSharing}
            disabled={!sharingReady}
            onChange={(value) => {
              if (!isApiConfigured) { updateSettings({ allowSharing: value }); return; }
              setSharingReady(false);
              void saveSetting('storyAllowSharing', value).then((result) => {
                if (result.ok) updateSettings({ allowSharing: value }); else show('Could not save sharing settings. Try again.');
              }).finally(() => setSharingReady(true));
            }}
          />
          <ToggleRow
            title="Also share to Facebook"
            hint="Saves the choice only. No Facebook account is linked in this app."
            value={settings.shareToFacebook}
            onChange={(value) => updateSettings({ shareToFacebook: value })}
          />
          <ToggleRow
            title="Save viewers data"
            hint="Keep viewers and likes after the story expires"
            value={settings.saveViewers}
            onChange={(value) => updateSettings({ saveViewers: value })}
          />
          <ToggleRow
            title="Save to archive"
            hint="Keep the story after 24 hours"
            value={settings.saveToArchive}
            onChange={(value) => updateSettings({ saveToArchive: value })}
          />
          <ToggleRow
            title="Save to gallery"
            hint="Also save the photo or video to the device"
            value={settings.saveToGallery}
            onChange={(value) => updateSettings({ saveToGallery: value })}
          />
        </Section>

        <Section title="Audience">
          <Pressable
            onPress={() => setOpenList(openList === 'hide' ? null : 'hide')}
            style={styles.row}
            accessibilityRole="button"
            accessibilityLabel="Hide story from"
          >
            <View style={styles.rowText}>
              <Text style={styles.rowTitle}>Hide story from</Text>
              <Text style={styles.rowHint}>
                {hiddenAccounts.length ? `${hiddenAccounts.length} account(s)` : 'Nobody yet'}
              </Text>
            </View>
            <Ionicons name={openList === 'hide' ? 'chevron-up' : 'chevron-down'} size={19} color={STORY.muted} />
          </Pressable>
          {openList === 'hide'
            ? people.map((username) => {
                const hidden = hiddenAccounts.includes(username);
                return (
                  <Pressable
                    key={username}
                    onPress={() => void setAudienceMember('hideStoryFrom', username, !hidden).then((ok) => {
                      if (!ok) show('Could not update story privacy. Try again.');
                    })}
                    style={styles.personRow}
                    accessibilityRole="button"
                    accessibilityLabel={`${hidden ? 'Unhide' : 'Hide'} from ${username}`}
                  >
                    <Avatar source={users[username]?.avatar} name={username} size={34} />
                    <Text style={styles.personName}>{username}</Text>
                    <Ionicons
                      name={hidden ? 'eye-off' : 'eye-outline'}
                      size={18}
                      color={hidden ? STORY.heart : STORY.muted}
                    />
                  </Pressable>
                );
              })
            : null}

          <Pressable
            onPress={() => setOpenList(openList === 'close' ? null : 'close')}
            style={styles.row}
            accessibilityRole="button"
            accessibilityLabel="Close friends list"
          >
            <View style={styles.rowText}>
              <Text style={styles.rowTitle}>Close friends</Text>
              <Text style={styles.rowHint}>{closeFriends.length} people</Text>
            </View>
            <Ionicons name={openList === 'close' ? 'chevron-up' : 'chevron-down'} size={19} color={STORY.muted} />
          </Pressable>
          {openList === 'close'
            ? people.map((username) => {
                const included = closeFriends.includes(username);
                return (
                  <Pressable
                    key={username}
                    onPress={() => void (async () => {
                      const friends = useCloseFriendsStore.getState();
                      const result = included ? await friends.removeCloseFriend(username) : await friends.addCloseFriend(username);
                      if (result === false || result === 'failed') show('Could not update Close Friends. Try again.');
                      else if (result === 'not_following') show('Follow this account first.');
                    })()}
                    style={styles.personRow}
                    accessibilityRole="button"
                    accessibilityLabel={`${included ? 'Remove' : 'Add'} ${username} ${included ? 'from' : 'to'} close friends`}
                  >
                    <Avatar source={users[username]?.avatar} name={username} size={34} />
                    <Text style={styles.personName}>{username}</Text>
                    <Ionicons
                      name={included ? 'checkmark-circle' : 'ellipse-outline'}
                      size={20}
                      color={included ? STORY.green : STORY.muted}
                    />
                  </Pressable>
                );
              })
            : null}
          <Pressable onPress={() => go('/settings/close-friends')} style={styles.linkRow}>
            <Text style={styles.linkText}>Manage close friends in Settings</Text>
            <Ionicons name="chevron-forward" size={16} color={STORY.muted} />
          </Pressable>
          <Pressable onPress={() => go('/settings/hide-story')} style={styles.linkRow}>
            <Text style={styles.linkText}>Manage hidden accounts in Settings</Text>
            <Ionicons name="chevron-forward" size={16} color={STORY.muted} />
          </Pressable>
        </Section>

        <Text style={styles.footnote}>
          Privacy changes apply to your active stories. Close Friends stories only reach
          the people on that list.
        </Text>
      </ScrollView>
      <Notice message={notice} />
    </View>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.card}>{children}</View>
    </View>
  );
}

function ToggleRow({
  title,
  hint,
  value,
  onChange,
  disabled,
}: {
  title: string;
  hint: string;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <View style={styles.row}>
      <View style={styles.rowText}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.rowHint}>{hint}</Text>
      </View>
      <Switch
        value={value}
        disabled={disabled}
        onValueChange={onChange}
        trackColor={{ false: '#3A3A3A', true: STORY.blue }}
        thumbColor="#FFFFFF"
        accessibilityLabel={title}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: STORY.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  title: { color: STORY.text, fontSize: 17, fontWeight: '700' },
  content: { paddingHorizontal: 16, gap: 18 },
  section: { gap: 8 },
  sectionTitle: { color: STORY.muted, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 },
  card: { backgroundColor: STORY.sheet, borderRadius: 14, paddingHorizontal: 14 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: STORY.sheetBorder,
  },
  rowText: { flex: 1 },
  rowTitle: { color: STORY.text, fontSize: 15, fontWeight: '500' },
  rowHint: { color: STORY.muted, fontSize: 12, marginTop: 2 },
  segment: {
    flexDirection: 'row',
    backgroundColor: STORY.input,
    borderRadius: 10,
    padding: 3,
    marginVertical: 8,
  },
  segmentButton: { flex: 1, alignItems: 'center', paddingVertical: 7, borderRadius: 8 },
  segmentActive: { backgroundColor: '#FFFFFF' },
  segmentText: { color: STORY.text, fontSize: 13, fontWeight: '600' },
  segmentTextActive: { color: '#000000' },
  personRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: STORY.sheetBorder,
  },
  personName: { flex: 1, color: STORY.text, fontSize: 14, fontWeight: '500' },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
  },
  linkText: { color: STORY.blue, fontSize: 13, fontWeight: '600' },
  footnote: { color: STORY.muted, fontSize: 12, lineHeight: 18, paddingHorizontal: 2 },
});
