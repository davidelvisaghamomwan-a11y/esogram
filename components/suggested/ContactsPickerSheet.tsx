/**
 * Manage Contacts bottom sheet.
 *
 * This is the picker behind Settings -> Suggested accounts -> Manage Contacts.
 * It lists the demo phone book and can turn contact-based suggestions on or
 * off. No device permission is requested in Expo Go; the Worker would replace
 * `SUGGESTED_CONTACTS` with the uploaded contact hashes.
 */
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { SUGGESTED_CONTACTS } from '@/data/mockSuggested';
import { useSuggestedPalette } from '@/lib/suggestedTheme';
import { ListRow, PrimaryButton, Sheet } from '@/components/profile/ui';
import { useSuggestedStore } from '@/store/suggestedStore';

export function ContactsPickerSheet({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const palette = useSuggestedPalette();
  const useContacts = useSuggestedStore((state) => state.preferences.useContacts);
  const setPreference = useSuggestedStore((state) => state.setPreference);
  const [invited, setInvited] = useState<string[]>([]);

  return (
    <Sheet visible={visible} onClose={onClose} title="Manage Contacts">
      <View style={[styles.allowRow, { borderBottomColor: palette.border }]}>
        <View style={styles.allowBody}>
          <Text style={[styles.allowTitle, { color: palette.text }]}>Use contacts for suggestions</Text>
          <Text style={[styles.allowText, { color: palette.secondary }]}>
            Find people you know who already use Instagram.
          </Text>
        </View>
        <Switch
          value={useContacts}
          onValueChange={(value) => setPreference('useContacts', value)}
          trackColor={{ true: palette.follow, false: palette.border }}
          thumbColor="#FFFFFF"
          ios_backgroundColor={palette.border}
          accessibilityLabel="Use contacts for suggestions"
        />
      </View>

      {SUGGESTED_CONTACTS.map((contact) => {
        const isInvited = contact.invited || invited.includes(contact.id);
        return (
          <ListRow
            key={contact.id}
            title={contact.name}
            subtitle={contact.username ? `@${contact.username}` : contact.phone}
            icon={contact.username ? 'person-circle-outline' : 'person-add-outline'}
            right={
              contact.username ? undefined : (
                <Pressable
                  onPress={() => setInvited((current) => [...current, contact.id])}
                  disabled={isInvited}
                  accessibilityRole="button"
                  accessibilityLabel={isInvited ? `${contact.name} invited` : `Invite ${contact.name}`}>
                  <Text style={[styles.invite, { color: isInvited ? palette.secondary : palette.follow }]}>
                    {isInvited ? 'Invited' : 'Invite'}
                  </Text>
                </Pressable>
              )
            }
            onPress={
              contact.username
                ? undefined
                : () => setInvited((current) => [...current, contact.id])
            }
          />
        );
      })}

      <View style={styles.footer}>
        <PrimaryButton label="Done" onPress={onClose} />
        <Text style={[styles.note, { color: palette.secondary }]}>
          <Ionicons name="lock-closed-outline" size={12} color={palette.secondary} /> Contacts are
          only used to find accounts. They are never shown to other people.
        </Text>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  allowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  allowBody: { flex: 1 },
  allowTitle: { fontSize: 15, fontWeight: '700' },
  allowText: { fontSize: 12, marginTop: 2 },
  invite: { fontSize: 14, fontWeight: '700', paddingHorizontal: 4 },
  footer: { paddingTop: 16, paddingBottom: 8, gap: 12 },
  note: { fontSize: 12, lineHeight: 17, textAlign: 'center' },
});
