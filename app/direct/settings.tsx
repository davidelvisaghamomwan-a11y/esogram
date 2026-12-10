/**
 * Message settings — instaclone://direct/settings
 *
 * The DM side of Settings > Messages and story replies: who can message you,
 * who can add you to groups, who can call, requests, read receipts, presence,
 * auto-download and hidden words. Every switch writes to `store/dmStore.ts`,
 * so the rest of the app behaves the same way at once.
 */
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useDmStore } from '@/store/dmStore';
import { ChoiceSheet, type ChoiceOption } from '@/components/dm/ui';
import { ListRow, Notice, ScreenHeader, useNotice } from '@/components/profile/ui';
import { go } from '@/utils/navigation';

type Audience = 'everyone' | 'following' | 'no_one';
type GroupAudience = 'everyone' | 'following';
type CallAudience = 'everyone' | 'following' | 'no_one';
type Download = 'wifi' | 'cellular' | 'never';

const AUDIENCE: ChoiceOption<Audience>[] = [
  { value: 'everyone', label: 'Everyone', detail: 'Anyone can start a chat with you.' },
  { value: 'following', label: 'People you follow', detail: 'Only accounts you follow.' },
  { value: 'no_one', label: 'No one', detail: 'New chats go to requests and stay hidden.' },
];

const GROUP_AUDIENCE: ChoiceOption<GroupAudience>[] = [
  { value: 'everyone', label: 'Everyone', detail: 'Anyone can add you to a group.' },
  { value: 'following', label: 'People you follow', detail: 'Only accounts you follow.' },
];

const CALL_AUDIENCE: ChoiceOption<CallAudience>[] = [
  { value: 'everyone', label: 'Everyone' },
  { value: 'following', label: 'People you follow' },
  { value: 'no_one', label: 'No one' },
];

const DOWNLOAD: ChoiceOption<Download>[] = [
  { value: 'wifi', label: 'Wi-Fi only', detail: 'Save data on mobile networks.' },
  { value: 'cellular', label: 'Wi-Fi and mobile data' },
  { value: 'never', label: 'Never' },
];

const AUDIENCE_LABEL: Record<Audience, string> = {
  everyone: 'Everyone',
  following: 'People you follow',
  no_one: 'No one',
};

export default function DmSettingsScreen() {
  const theme = useTheme();
  const { safeBottom } = useLayout();
  const settings = useDmStore((state) => state.settings);
  const setSettings = useDmStore((state) => state.setSettings);
  const addHiddenWord = useDmStore((state) => state.addHiddenWord);
  const removeHiddenWord = useDmStore((state) => state.removeHiddenWord);
  const { notice, show } = useNotice();

  const [messagesChoice, setMessagesChoice] = useState(false);
  const [groupsChoice, setGroupsChoice] = useState(false);
  const [callsChoice, setCallsChoice] = useState(false);
  const [downloadChoice, setDownloadChoice] = useState(false);
  const [wordsOpen, setWordsOpen] = useState(false);
  const [word, setWord] = useState('');

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <ScreenHeader title="Message settings" />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: safeBottom + 32, paddingHorizontal: 16 }}>
        <Text style={[styles.section, { color: theme.textMuted }]}>Message controls</Text>
        <ListRow
          title="Who can message you"
          subtitle={AUDIENCE_LABEL[settings.whoCanMessage]}
          icon="chatbubbles-outline"
          onPress={() => setMessagesChoice(true)}
        />
        <ListRow
          title="Who can add you to groups"
          subtitle={settings.whoCanAddToGroups === 'everyone' ? 'Everyone' : 'People you follow'}
          icon="people-outline"
          onPress={() => setGroupsChoice(true)}
        />
        <ListRow
          title="Who can call you"
          subtitle={AUDIENCE_LABEL[settings.whoCanCall]}
          icon="call-outline"
          onPress={() => setCallsChoice(true)}
        />

        <Text style={[styles.section, { color: theme.textMuted }]}>Requests</Text>
        <ListRow
          title="Message requests"
          subtitle="Keep messages from people you do not follow in requests."
          right={
            <Switch
              value={settings.messageRequests}
              onValueChange={(value) => setSettings({ messageRequests: value })}
              trackColor={{ true: theme.accent, false: theme.border }}
            />
          }
        />
        <ListRow
          title="Filter unknown senders"
          subtitle="Move requests with links or spam words to hidden requests."
          right={
            <Switch
              value={settings.filterUnknown}
              onValueChange={(value) => setSettings({ filterUnknown: value })}
              trackColor={{ true: theme.accent, false: theme.border }}
            />
          }
        />
        <ListRow
          title="Hidden words"
          subtitle={`${settings.hiddenWords.length} words`}
          icon="eye-off-outline"
          onPress={() => setWordsOpen(true)}
        />

        <Text style={[styles.section, { color: theme.textMuted }]}>Privacy</Text>
        <ListRow
          title="Read receipts"
          subtitle="Let people see when you have read their message."
          right={
            <Switch
              value={settings.readReceipts}
              onValueChange={(value) => setSettings({ readReceipts: value })}
              trackColor={{ true: theme.accent, false: theme.border }}
            />
          }
        />
        <ListRow
          title="Show activity status"
          subtitle="Show a green dot when you are active."
          right={
            <Switch
              value={settings.activityStatus}
              onValueChange={(value) => setSettings({ activityStatus: value })}
              trackColor={{ true: theme.accent, false: theme.border }}
            />
          }
        />
        <ListRow
          title="Typing indicator"
          subtitle="Show when you are typing."
          right={
            <Switch
              value={settings.typingIndicator}
              onValueChange={(value) => setSettings({ typingIndicator: value })}
              trackColor={{ true: theme.accent, false: theme.border }}
            />
          }
        />

        <Text style={[styles.section, { color: theme.textMuted }]}>Media</Text>
        <ListRow
          title="Auto-download media"
          subtitle={
            settings.autoDownload === 'wifi'
              ? 'Wi-Fi only'
              : settings.autoDownload === 'cellular'
                ? 'Wi-Fi and mobile data'
                : 'Never'
          }
          icon="download-outline"
          onPress={() => setDownloadChoice(true)}
        />

        <Text style={[styles.section, { color: theme.textMuted }]}>Safety</Text>
        <ListRow title="Blocked accounts" icon="ban-outline" onPress={() => go('/settings/blocked')} />
        <ListRow
          title="Report a problem"
          icon="flag-outline"
          onPress={() => show('Report sent')}
        />

        <Text style={[styles.footer, { color: theme.textMuted }]}>
          Message settings apply to new chats and calls. Existing conversations keep their own mute
          and pin state.
        </Text>
      </ScrollView>

      <ChoiceSheet
        visible={messagesChoice}
        title="Who can message you"
        options={AUDIENCE}
        value={settings.whoCanMessage}
        onSelect={(value) => setSettings({ whoCanMessage: value })}
        onClose={() => setMessagesChoice(false)}
      />
      <ChoiceSheet
        visible={groupsChoice}
        title="Who can add you to groups"
        options={GROUP_AUDIENCE}
        value={settings.whoCanAddToGroups}
        onSelect={(value) => setSettings({ whoCanAddToGroups: value })}
        onClose={() => setGroupsChoice(false)}
      />
      <ChoiceSheet
        visible={callsChoice}
        title="Who can call you"
        options={CALL_AUDIENCE}
        value={settings.whoCanCall}
        onSelect={(value) => setSettings({ whoCanCall: value })}
        onClose={() => setCallsChoice(false)}
      />
      <ChoiceSheet
        visible={downloadChoice}
        title="Auto-download media"
        options={DOWNLOAD}
        value={settings.autoDownload}
        onSelect={(value) => setSettings({ autoDownload: value })}
        onClose={() => setDownloadChoice(false)}
      />

      <Modal visible={wordsOpen} transparent animationType="slide" onRequestClose={() => setWordsOpen(false)}>
        <View style={styles.sheetRoot}>
          <Pressable style={styles.backdrop} onPress={() => setWordsOpen(false)} />
          <View
            style={[
              styles.sheet,
              { backgroundColor: theme.background, borderColor: theme.border, paddingBottom: safeBottom + 16 },
            ]}>
            <View style={[styles.handle, { backgroundColor: theme.border }]} />
            <Text style={[styles.sheetTitle, { color: theme.text }]}>Hidden words</Text>
            <Text style={[styles.sheetText, { color: theme.textMuted }]}>
              Messages with these words go to hidden requests.
            </Text>
            <View style={[styles.addRow, { backgroundColor: theme.dmInput }]}>
              <TextInput
                value={word}
                onChangeText={setWord}
                placeholder="Add a word or phrase"
                placeholderTextColor={theme.textMuted}
                style={[styles.addInput, { color: theme.text }]}
                onSubmitEditing={() => {
                  addHiddenWord(word);
                  setWord('');
                }}
              />
              <Pressable
                onPress={() => {
                  addHiddenWord(word);
                  setWord('');
                }}
                style={styles.addButton}
                accessibilityRole="button"
                accessibilityLabel="Add word">
                <Ionicons name="add-circle" size={26} color={theme.accent} />
              </Pressable>
            </View>
            <ScrollView style={{ maxHeight: 300 }}>
              {settings.hiddenWords.map((item) => (
                <View key={item} style={[styles.wordRow, { borderBottomColor: theme.border }]}>
                  <Text style={[styles.word, { color: theme.text }]}>{item}</Text>
                  <Pressable
                    onPress={() => removeHiddenWord(item)}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${item}`}>
                    <Ionicons name="close" size={20} color={theme.textMuted} />
                  </Pressable>
                </View>
              ))}
              {settings.hiddenWords.length === 0 ? (
                <Text style={[styles.sheetText, { color: theme.textMuted, paddingVertical: 16 }]}>
                  No hidden words yet.
                </Text>
              ) : null}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  section: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    paddingTop: 20,
    paddingBottom: 4,
  },
  footer: { fontSize: 11, lineHeight: 17, paddingTop: 20 },
  sheetRoot: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: {
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
    paddingHorizontal: 16,
  },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, marginBottom: 12 },
  sheetTitle: { fontSize: 17, fontWeight: '700', textAlign: 'center' },
  sheetText: { fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 4 },
  addRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    paddingLeft: 12,
    marginTop: 12,
  },
  addInput: { flex: 1, fontSize: 14, minHeight: 46 },
  addButton: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
  wordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 46,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  word: { fontSize: 14 },
});
