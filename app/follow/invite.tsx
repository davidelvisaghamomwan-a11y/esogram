/**
 * Follow and Invite Friends — /follow/invite
 *
 * screens.md, "Follow & Invite Friends": ask for contacts, list the contacts
 * that are on Esogram and the ones to invite. The contacts are fixtures while
 * `SPEC_STUBS.family` is on; no address book is read.
 */
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader } from '@/components/ui/AppHeader';
import { Button } from '@/components/ui/Button';
import { ListRow } from '@/components/ui/ListRow';
import { BORDER, RADIUS, SPACE } from '@/lib/design';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';
import { go } from '@/utils/navigation';

const ON_ESOGRAM = [
  { username: 'sarah_smith', name: 'Sarah Smith', note: 'Follows you' },
  { username: 'travelwithlena', name: 'Lena Park', note: '3 mutual followers' },
  { username: 'mike_photo', name: 'Mike Johnson', note: 'Follows you' },
];

const TO_INVITE = [
  { name: 'James Rivera', contact: '+1 (555) 234-7891' },
  { name: 'Maria Lopez', contact: 'maria.lopez@email.com' },
  { name: 'Noah Patel', contact: '+1 (555) 908-1140' },
];

export default function FollowInviteFriendsScreen() {
  const theme = useTheme();
  const [connected, setConnected] = useState(false);
  const [following, setFollowing] = useState<Record<string, boolean>>({});

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['bottom']}>
      <AppHeader title="Follow and Invite Friends" />
      <ScrollView contentContainerStyle={styles.content}>
        {!connected ? (
          <View style={styles.prompt}>
            <View style={[styles.iconCircle, { backgroundColor: theme.accentSoft }]}>
              <Ionicons name="people-outline" size={34} color={theme.accent} />
            </View>
            <Text style={[type.h3, { color: theme.text, textAlign: 'center' }]}>
              Find friends from your contacts
            </Text>
            <Text style={[type.body, { color: theme.textMuted, textAlign: 'center' }]}>
              Connect your contacts to find people you know on Esogram and invite the rest. Your
              contacts are not stored.
            </Text>
            <Button label="Connect Contacts" fullWidth onPress={() => setConnected(true)} />
            <Button label="Not now" variant="ghost" fullWidth onPress={() => setConnected(true)} />
          </View>
        ) : (
          <>
            <Text style={[type.overline, { color: theme.textMuted }]}>Contacts on Esogram</Text>
            <View style={[styles.group, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              {ON_ESOGRAM.map((person) => (
                <ListRow
                  key={person.username}
                  title={person.username}
                  subtitle={person.name}
                  detail={person.note}
                  icon="person-circle-outline"
                  right={
                    <Button
                      label={following[person.username] ? 'Following' : 'Follow'}
                      size="sm"
                      variant={following[person.username] ? 'secondary' : 'primary'}
                      onPress={() =>
                        setFollowing((current) => ({
                          ...current,
                          [person.username]: !current[person.username],
                        }))
                      }
                    />
                  }
                  onPress={() => go(`/profile/${person.username}`)}
                />
              ))}
            </View>

            <Text style={[type.overline, { color: theme.textMuted }]}>Invite to Esogram</Text>
            <View style={[styles.group, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              {TO_INVITE.map((person) => (
                <ListRow
                  key={person.name}
                  title={person.name}
                  subtitle={person.contact}
                  icon="person-add-outline"
                  right={
                    <Button
                      label="Invite"
                      size="sm"
                      variant="secondary"
                      onPress={() => go(`/invite?name=${encodeURIComponent(person.name)}`)}
                    />
                  }
                />
              ))}
            </View>

            <Text style={[type.caption, { color: theme.textMuted, textAlign: 'center' }]}>
              Contacts come from fixtures in this build. No address book is read.
            </Text>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: SPACE.lg, gap: SPACE.md, paddingBottom: SPACE.xxl },
  prompt: { alignItems: 'center', gap: SPACE.md, paddingVertical: SPACE.xl },
  iconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  group: { borderRadius: RADIUS.lg, borderWidth: BORDER.hairline, overflow: 'hidden' },
});
