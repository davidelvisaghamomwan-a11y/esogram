/**
 * Notification settings — /settings/notifications
 *
 * Deep link: instaclone://settings/notifications
 *
 * Every switch writes three places at once: the Zustand store (so the badge and
 * the list react at once), AsyncStorage (so a restart keeps it) and
 * `PATCH /api/settings/notifications` (so the server can stop the push before
 * it is sent). The two test rows exist because Expo Go cannot receive remote
 * push: they prove the banner, the route and the badge on the device you hold.
 */
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ListRow, Notice, Sheet, useNotice } from '@/components/profile/ui';
import { NotificationToast } from '@/components/notifications/NotificationToast';
import { useNotificationPalette } from '@/lib/notificationTheme';
import {
  seedNotifications,
  type NotificationSettingsState,
} from '@/lib/notificationData';
import { registerForPushToken, showTestNotification } from '@/lib/notificationApi';
import { useNotificationStore } from '@/store/notificationStore';
import { go, goBack } from '@/utils/navigation';

type Picker = {
  title: string;
  value: string;
  options: { value: string; label: string }[];
  onPick: (value: string) => void;
};

const SOUNDS = ['Default', 'Chime', 'Pop', 'Ping', 'None'].map((name) => ({
  value: name,
  label: name,
}));

const TIMES = Array.from({ length: 48 }).map((_, index) => {
  const hours = String(Math.floor(index / 2)).padStart(2, '0');
  const minutes = index % 2 === 0 ? '00' : '30';
  return { value: `${hours}:${minutes}`, label: `${hours}:${minutes}` };
});

export default function NotificationsSettingsScreen() {
  const palette = useNotificationPalette();
  const settings = useNotificationStore((state) => state.settings);
  const updateSettings = useNotificationStore((state) => state.updateSettings);
  const receive = useNotificationStore((state) => state.receive);
  const mutedUsers = useNotificationStore((state) => state.mutedUsers);
  const unmuteUser = useNotificationStore((state) => state.unmuteUser);
  const { notice, show } = useNotice();
  const [picker, setPicker] = useState<Picker | null>(null);

  const set = <K extends keyof NotificationSettingsState>(key: K, value: NotificationSettingsState[K]) =>
    updateSettings({ [key]: value } as Partial<NotificationSettingsState>);

  const activityDisabled = !settings.push;

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: palette.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: palette.border }]}>
        <Pressable
          onPress={() => goBack('/settings')}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={palette.text} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: palette.text }]}>Notifications</Text>
        <View style={styles.iconButton} />
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 48 }}>
        {notice ? <Notice message={notice} /> : null}

        <Text style={[styles.section, { color: palette.secondary }]}>Push notifications</Text>
        <ToggleRow
          title="Push notifications"
          subtitle="The master switch. Off stops every banner on this phone."
          value={settings.push}
          onChange={(value) => set('push', value)}
        />

        <View style={[styles.block, activityDisabled ? styles.blockDisabled : null]}>
          <Text style={[styles.section, { color: palette.secondary }]}>Activity</Text>
          <SegmentRow
            title="Likes"
            subtitle="Likes on posts, reels, comments and stories."
            value={settings.likes}
            options={[
              { value: 'on', label: 'On' },
              { value: 'following', label: 'People I follow' },
              { value: 'off', label: 'Off' },
            ]}
            onChange={(value) => set('likes', value as NotificationSettingsState['likes'])}
            disabled={activityDisabled}
          />
          <ToggleRow
            title="Comments"
            subtitle="Comments and replies on your posts."
            value={settings.comments}
            onChange={(value) => set('comments', value)}
            disabled={activityDisabled}
          />
          <ToggleRow
            title="New followers"
            subtitle="When someone starts following you."
            value={settings.followers}
            onChange={(value) => set('followers', value)}
            disabled={activityDisabled}
          />
          <ToggleRow
            title="Follow requests"
            subtitle="When a private account asks to follow you."
            value={settings.followRequests}
            onChange={(value) => set('followRequests', value)}
            disabled={activityDisabled}
          />
          <ToggleRow
            title="Direct messages"
            subtitle="Messages, story replies and mentions in chat."
            value={settings.messages}
            onChange={(value) => set('messages', value)}
            disabled={activityDisabled}
          />
          <ToggleRow
            title="Story"
            subtitle="Story likes, replies and mentions."
            value={settings.story}
            onChange={(value) => set('story', value)}
            disabled={activityDisabled}
          />
          <ToggleRow
            title="Live"
            subtitle="When an account you follow goes live."
            value={settings.live}
            onChange={(value) => set('live', value)}
            disabled={activityDisabled}
          />
          <ToggleRow
            title="Suggested for you"
            subtitle="Accounts Instagram thinks you may know."
            value={settings.suggested}
            onChange={(value) => set('suggested', value)}
            disabled={activityDisabled}
          />
        </View>

        <Text style={[styles.section, { color: palette.secondary }]}>Email notifications</Text>
        <ToggleRow
          title="Email notifications"
          subtitle="A summary in your inbox, never one email per like."
          value={settings.email}
          onChange={(value) => set('email', value)}
        />
        <SegmentRow
          title="Frequency"
          subtitle="How often the summary arrives."
          value={settings.emailFrequency}
          options={[
            { value: 'daily', label: 'Daily' },
            { value: 'weekly', label: 'Weekly' },
          ]}
          onChange={(value) => set('emailFrequency', value as 'daily' | 'weekly')}
          disabled={!settings.email}
        />

        <Text style={[styles.section, { color: palette.secondary }]}>Sound and vibration</Text>
        <ToggleRow
          title="Sound"
          subtitle="Play a sound for each banner."
          value={settings.sound}
          onChange={(value) => set('sound', value)}
          disabled={!settings.push}
        />
        <Pressable
          onPress={() =>
            setPicker({
              title: 'Notification sound',
              value: settings.soundName,
              options: SOUNDS,
              onPick: (value) => set('soundName', value),
            })
          }
          style={[styles.row, { borderBottomColor: palette.border }, !settings.push ? styles.blockDisabled : null]}
          accessibilityRole="button"
          accessibilityLabel="Choose notification sound">
          <View style={styles.rowText}>
            <Text style={[styles.rowTitle, { color: palette.text }]}>Sound name</Text>
            <Text style={[styles.rowSubtitle, { color: palette.secondary }]}>
              What a new notification plays.
            </Text>
          </View>
          <Text style={[styles.value, { color: palette.secondary }]}>{settings.soundName}</Text>
          <Ionicons name="chevron-forward" size={18} color={palette.secondary} />
        </Pressable>
        <ToggleRow
          title="Vibration"
          subtitle="A short buzz for each banner."
          value={settings.vibration}
          onChange={(value) => set('vibration', value)}
          disabled={!settings.push}
        />

        <Text style={[styles.section, { color: palette.secondary }]}>Quiet mode</Text>
        <ToggleRow
          title="Do not disturb"
          subtitle="Silence banners between two times."
          value={settings.quietHours}
          onChange={(value) => set('quietHours', value)}
        />
        <Pressable
          onPress={() =>
            setPicker({
              title: 'Quiet from',
              value: settings.quietFrom,
              options: TIMES,
              onPick: (value) => set('quietFrom', value),
            })
          }
          style={[styles.row, { borderBottomColor: palette.border }, !settings.quietHours ? styles.blockDisabled : null]}
          accessibilityRole="button"
          accessibilityLabel="Choose the quiet start time">
          <View style={styles.rowText}>
            <Text style={[styles.rowTitle, { color: palette.text }]}>From</Text>
          </View>
          <Text style={[styles.value, { color: palette.secondary }]}>{settings.quietFrom}</Text>
        </Pressable>
        <Pressable
          onPress={() =>
            setPicker({
              title: 'Quiet until',
              value: settings.quietTo,
              options: TIMES,
              onPick: (value) => set('quietTo', value),
            })
          }
          style={[styles.row, { borderBottomColor: palette.border }, !settings.quietHours ? styles.blockDisabled : null]}
          accessibilityRole="button"
          accessibilityLabel="Choose the quiet end time">
          <View style={styles.rowText}>
            <Text style={[styles.rowTitle, { color: palette.text }]}>To</Text>
          </View>
          <Text style={[styles.value, { color: palette.secondary }]}>{settings.quietTo}</Text>
        </Pressable>

        <Text style={[styles.section, { color: palette.secondary }]}>Badge</Text>
        <ToggleRow
          title="Badge count"
          subtitle="Show the unread number on the app icon."
          value={settings.badge}
          onChange={(value) => set('badge', value)}
        />

        <Text style={[styles.section, { color: palette.secondary }]}>Muted</Text>
        <ListRow
          icon="notifications-off-outline"
          title="Muted notifications"
          subtitle="Messages, stories and posts from muted accounts"
          onPress={() => go('/settings/muted/messages')}
        />

        {mutedUsers.length ? (
          <>
            <Text style={[styles.section, { color: palette.secondary }]}>Muted accounts</Text>
            {mutedUsers.map((username) => (
              <ListRow
                key={username}
                icon="notifications-off-outline"
                title={`@${username}`}
                subtitle="Their activity is hidden from your list."
                right={<Text style={{ color: palette.blue, fontWeight: '700' }}>Unmute</Text>}
                onPress={() => unmuteUser(username)}
              />
            ))}
          </>
        ) : null}

        <Text style={[styles.section, { color: palette.secondary }]}>Try it</Text>
        <ListRow
          icon="notifications-outline"
          title="Send a test push"
          subtitle="A local banner with a real tap route."
          onPress={async () => {
            const ok = await showTestNotification();
            show(
              ok
                ? 'Test banner sent. Tap it to open the post.'
                : 'Push needs a development build and permission on this device.'
            );
          }}
        />
        <ListRow
          icon="eye-outline"
          title="Preview the in-app banner"
          subtitle="Shows the overlay and adds 1 to the badge."
          onPress={() => {
            const template = seedNotifications()[0];
            receive({
              ...template,
              id: `test-${Date.now()}`,
              at: new Date().toISOString(),
              text: 'liked your post',
              detail: 'A live preview of the Activity banner.',
              read: false,
            });
          }}
        />
        <ListRow
          icon="phone-portrait-outline"
          title="Register this device for push"
          subtitle="Saves the Expo push token to POST /api/me/push-token."
          onPress={async () => {
            const token = await registerForPushToken();
            show(
              token
                ? `Push token saved: ${token.slice(0, 18)}…`
                : 'No push token here. Expo Go and the web cannot register one.'
            );
          }}
        />

        <Text style={[styles.footnote, { color: palette.secondary }]}>
          Settings are saved on this device and sent to the server when a connection is available.
        </Text>
      </ScrollView>

      <Sheet
        visible={picker !== null}
        onClose={() => setPicker(null)}
        title={picker?.title}>
        {picker?.options.map((option) => (
          <ListRow
            key={option.value}
            title={option.label}
            right={
              option.value === picker.value ? (
                <Ionicons name="checkmark" size={20} color={palette.blue} />
              ) : undefined
            }
            onPress={() => {
              picker.onPick(option.value);
              setPicker(null);
            }}
          />
        ))}
      </Sheet>

      <NotificationToast />
    </SafeAreaView>
  );
}

function ToggleRow({
  title,
  subtitle,
  value,
  onChange,
  disabled = false,
}: {
  title: string;
  subtitle?: string;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  const palette = useNotificationPalette();
  return (
    <View
      style={[
        styles.row,
        { borderBottomColor: palette.border },
        disabled ? styles.blockDisabled : null,
      ]}>
      <View style={styles.rowText}>
        <Text style={[styles.rowTitle, { color: palette.text }]}>{title}</Text>
        {subtitle ? (
          <Text style={[styles.rowSubtitle, { color: palette.secondary }]}>{subtitle}</Text>
        ) : null}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        trackColor={{ true: palette.blue, false: palette.border }}
        thumbColor="#FFFFFF"
        accessibilityLabel={title}
      />
    </View>
  );
}

function SegmentRow({
  title,
  subtitle,
  value,
  options,
  onChange,
  disabled = false,
}: {
  title: string;
  subtitle?: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const palette = useNotificationPalette();
  return (
    <View
      style={[styles.row, styles.rowColumn, { borderBottomColor: palette.border }]}>
      <View style={styles.rowText}>
        <Text style={[styles.rowTitle, { color: palette.text }]}>{title}</Text>
        {subtitle ? (
          <Text style={[styles.rowSubtitle, { color: palette.secondary }]}>{subtitle}</Text>
        ) : null}
      </View>
      <View style={[styles.segments, { opacity: disabled ? 0.45 : 1 }]}>
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <Pressable
              key={option.value}
              onPress={() => !disabled && onChange(option.value)}
              style={[
                styles.segment,
                { borderColor: palette.border },
                selected ? { backgroundColor: palette.text, borderColor: palette.text } : null,
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected, disabled }}
              accessibilityLabel={`${title}: ${option.label}`}>
              <Text
                style={[
                  styles.segmentText,
                  { color: selected ? palette.background : palette.text },
                ]}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 2,
  },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, fontSize: 17, fontWeight: '700', textAlign: 'center' },
  section: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    paddingHorizontal: 16,
    paddingTop: 20,
    paddingBottom: 6,
  },
  block: {},
  blockDisabled: { opacity: 0.5 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    minHeight: 56,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowColumn: { alignItems: 'flex-start' },
  rowText: { flex: 1, minWidth: 0 },
  rowTitle: { fontSize: 15 },
  rowSubtitle: { fontSize: 12, marginTop: 3, lineHeight: 16 },
  value: { fontSize: 14 },
  segments: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  segment: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    minHeight: 32,
    justifyContent: 'center',
  },
  segmentText: { fontSize: 13, fontWeight: '700' },
  footnote: { fontSize: 12, lineHeight: 17, paddingHorizontal: 16, paddingTop: 20 },
});
