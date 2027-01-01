/**
 * Message request settings — esogram://settings/message-requests
 * https://esogram.app/settings/message-requests
 *
 * What each control does:
 * - Allow message requests: OFF is the same as "Nobody can message you". A
 *   stranger who tries sees "Can't message this account".
 * - Who can message you: Everyone, Followers or Nobody. Followers is the
 *   Instagram default for private accounts.
 * - Filter spam automatically: OFF sends suspicious requests to Requests
 *   instead of the Spam tab.
 * - Show hidden requests: the collapsed Hidden Requests row at the bottom of
 *   the Requests list.
 * - Blocked keywords: a message that contains one moves to Spam.
 * - Clear all requests: deletes every pending, spam and hidden request.
 */
import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import {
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
import { useRequestLists } from '@/store/requestStore';
import { EmptyDm } from '@/components/dm/ui';
import { ListRow, Notice, ScreenHeader, Sheet, useNotice } from '@/components/profile/ui';
import { go, goBack } from '@/utils/navigation';
import { confirm } from '@/utils/confirm';

type Who = 'everyone' | 'following' | 'no_one';

const WHO: { key: Who; title: string; note: string }[] = [
  { key: 'everyone', title: 'Everyone', note: 'Anyone can send you a request.' },
  { key: 'following', title: 'Followers', note: 'Only people who follow you can send a request.' },
  { key: 'no_one', title: 'Nobody', note: 'No one can message you. They see “Can’t message this account”.' },
];

export default function MessageRequestSettings() {
  const theme = useTheme();
  const { safeBottom } = useLayout();
  const settings = useDmStore((state) => state.settings);
  const setSettings = useDmStore((state) => state.setSettings);
  const addHiddenWord = useDmStore((state) => state.addHiddenWord);
  const removeHiddenWord = useDmStore((state) => state.removeHiddenWord);
  const threads = useDmStore((state) => state.threads);
  const declineRequest = useDmStore((state) => state.declineRequest);
  const { requests, spamRequests, hiddenRequests } = useRequestLists();
  const { notice, show } = useNotice();

  const [whoOpen, setWhoOpen] = useState(false);
  const [keywordOpen, setKeywordOpen] = useState(false);
  const [keyword, setKeyword] = useState('');

  const pending = useMemo(
    () => threads.filter((thread) => thread.request && thread.requestIncoming !== false),
    [threads]
  );

  const requestsOn = settings.messageRequests && settings.whoCanMessage !== 'no_one';

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <ScreenHeader title="Message Requests" onBack={() => goBack('/settings/messages')} />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: safeBottom + 40 }}>
        <View style={[styles.hero, { backgroundColor: theme.surface }]}>
          <Ionicons name="mail-unread-outline" size={20} color={theme.text} />
          <Text style={[styles.heroText, { color: theme.textMuted }]}>
            A request is a message from someone you do not follow. It waits here until you accept it,
            so a stranger never lands in your inbox.
          </Text>
        </View>

        <Text style={[styles.section, { color: theme.textMuted }]}>REQUESTS</Text>

        <ToggleRow
          title="Allow message requests"
          subtitle={requestsOn ? 'On' : 'Off — nobody can message you'}
          value={requestsOn}
          onChange={(value) => {
            setSettings({
              messageRequests: value,
              whoCanMessage: value
                ? settings.whoCanMessage === 'no_one'
                  ? 'everyone'
                  : settings.whoCanMessage
                : 'no_one',
            });
            show(value ? 'Requests on' : 'Requests off');
          }}
        />

        <Pressable
          onPress={() => setWhoOpen(true)}
          style={styles.row}
          accessibilityRole="button"
          accessibilityLabel="Who can message you">
          <View style={{ flex: 1 }}>
            <Text style={[styles.rowTitle, { color: theme.text }]}>Who can message you</Text>
            <Text style={[styles.rowSub, { color: theme.textMuted }]}>
              {WHO.find((item) => item.key === settings.whoCanMessage)?.title ?? 'Everyone'}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
        </Pressable>

        <ToggleRow
          title="Filter spam automatically"
          subtitle={
            settings.filterUnknown
              ? 'Suspicious requests go to the Spam tab'
              : 'Off — every request goes to Requests'
          }
          value={settings.filterUnknown}
          onChange={(value) => {
            setSettings({ filterUnknown: value });
            show(value ? 'Spam filter on' : 'Spam filter off');
          }}
        />

        <ToggleRow
          title="Show hidden requests"
          subtitle="A collapsed row at the bottom of Requests"
          value={settings.showHiddenRequests}
          onChange={(value) => setSettings({ showHiddenRequests: value })}
        />

        <Text style={[styles.section, { color: theme.textMuted }]}>BLOCKED KEYWORDS</Text>
        <Text style={[styles.help, { color: theme.textMuted }]}>
          A request that contains one of these words moves to Spam.
        </Text>
        <View style={styles.chips}>
          {settings.hiddenWords.length === 0 ? (
            <Text style={[styles.help, { color: theme.textMuted }]}>No keywords yet.</Text>
          ) : (
            settings.hiddenWords.map((word) => (
              <Pressable
                key={word}
                onPress={() => removeHiddenWord(word)}
                style={[styles.chip, { backgroundColor: theme.surface, borderColor: theme.border }]}
                accessibilityRole="button"
                accessibilityLabel={`Remove ${word}`}>
                <Text style={[styles.chipText, { color: theme.text }]}>{word}</Text>
                <Ionicons name="close" size={14} color={theme.textMuted} />
              </Pressable>
            ))
          )}
        </View>
        <ListRow
          title="Add keyword"
          icon="add-circle-outline"
          onPress={() => setKeywordOpen(true)}
        />

        <Text style={[styles.section, { color: theme.textMuted }]}>MANAGE</Text>
        <ListRow
          title="Blocked accounts"
          subtitle="People who can never message or find you"
          icon="ban-outline"
          onPress={() => go('/settings/blocked')}
        />
        <ListRow
          title="Clear all requests"
          subtitle={`${pending.length} waiting (${requests.length} requests, ${spamRequests.length} spam, ${hiddenRequests.length} hidden)`}
          icon="trash-outline"
          destructive
          onPress={async () => {
            if (pending.length === 0) {
              show('No requests to clear');
              return;
            }
            const ok = await confirm({
              title: 'Clear all requests?',
              message: 'Every pending, spam and hidden request is deleted. This cannot be undone.',
              confirmLabel: 'Clear all',
              destructive: true,
            });
            if (!ok) return;
            pending.forEach((thread) => declineRequest(thread.id));
            show('Requests cleared');
          }}
        />

        <Text style={[styles.footnote, { color: theme.textMuted }]}>
          If someone cannot message you, they see “Can’t message this account”. People you follow
          back always reach your inbox.
        </Text>

        {pending.length === 0 ? (
          <EmptyDm
            icon="mail-open-outline"
            title="No requests right now"
            text="When someone you do not follow messages you, it appears here."
          />
        ) : null}
      </ScrollView>

      <Sheet visible={whoOpen} onClose={() => setWhoOpen(false)} title="Who can message you">
        {WHO.map((item) => (
          <ListRow
            key={item.key}
            title={item.title}
            subtitle={item.note}
            icon={settings.whoCanMessage === item.key ? 'radio-button-on' : 'radio-button-off'}
            onPress={() => {
              setSettings({ whoCanMessage: item.key, messageRequests: item.key !== 'no_one' });
              setWhoOpen(false);
              show(`Messages from ${item.title.toLowerCase()}`);
            }}
          />
        ))}
      </Sheet>

      <Sheet visible={keywordOpen} onClose={() => setKeywordOpen(false)} title="Blocked keyword">
        <View style={[styles.inputWrap, { backgroundColor: theme.dmInput }]}>
          <TextInput
            value={keyword}
            onChangeText={setKeyword}
            placeholder="crypto, free money…"
            placeholderTextColor={theme.textMuted}
            style={[styles.input, { color: theme.text }]}
            autoFocus
            returnKeyType="done"
            onSubmitEditing={() => {
              if (!keyword.trim()) return;
              addHiddenWord(keyword);
              setKeyword('');
              setKeywordOpen(false);
              show('Keyword added');
            }}
          />
        </View>
        <Pressable
          onPress={() => {
            if (!keyword.trim()) return;
            addHiddenWord(keyword);
            setKeyword('');
            setKeywordOpen(false);
            show('Keyword added');
          }}
          style={[styles.primary, { backgroundColor: theme.accent }]}
          accessibilityRole="button">
          <Text style={[styles.primaryText, { color: theme.onAccent }]}>Add keyword</Text>
        </Pressable>
      </Sheet>

      <Notice message={notice} />
    </SafeAreaView>
  );
}

/** A label, a note and a switch. */
function ToggleRow({
  title,
  subtitle,
  value,
  onChange,
}: {
  title: string;
  subtitle: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  const theme = useTheme();
  return (
    <View style={styles.row}>
      <View style={{ flex: 1, paddingRight: 12 }}>
        <Text style={[styles.rowTitle, { color: theme.text }]}>{title}</Text>
        <Text style={[styles.rowSub, { color: theme.textMuted }]}>{subtitle}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ true: theme.accent, false: theme.border }}
        thumbColor="#FFFFFF"
        accessibilityLabel={title}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  hero: { flexDirection: 'row', gap: 10, margin: 16, padding: 14, borderRadius: 12 },
  heroText: { flex: 1, fontSize: 12, lineHeight: 18 },
  section: { fontSize: 11, fontWeight: '700', letterSpacing: 0.6, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  rowTitle: { fontSize: 14, fontWeight: '600' },
  rowSub: { fontSize: 12, marginTop: 2 },
  help: { fontSize: 12, paddingHorizontal: 16, paddingBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, paddingBottom: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 10, paddingVertical: 6 },
  chipText: { fontSize: 12 },
  footnote: { fontSize: 11, lineHeight: 16, paddingHorizontal: 16, paddingVertical: 14 },
  inputWrap: { borderRadius: 10, paddingHorizontal: 12, marginTop: 4 },
  input: { fontSize: 15, minHeight: 46 },
  primary: { minHeight: 46, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginTop: 12, marginBottom: 10 },
  primaryText: { fontSize: 14, fontWeight: '700' },
});
