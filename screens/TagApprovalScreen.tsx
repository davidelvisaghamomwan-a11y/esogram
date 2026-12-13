import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Poppins_700Bold } from '@expo-google-fonts/poppins/700Bold';
import { useFonts } from 'expo-font';
import { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TagApprovalButtons } from '@/components/TagApprovalButtons';
import { useTheme } from '@/lib/theme';
import { toImageSource } from '@/lib/feed';
import { tagAge, type TagApprovalItem, type TagDecision } from '@/types/TagApproval';
import { PendingTagsScreen } from '@/screens/PendingTagsScreen';

export function TagApprovalScreen({
  route, items, loading, error, busy, onBack, onRefresh, onDecision,
}: {
  route: { params: { postId?: string } };
  items: TagApprovalItem[];
  loading: boolean;
  error: string | null;
  busy: boolean;
  onBack: () => void;
  onRefresh: () => void;
  onDecision: (tagIds: string[], decision: TagDecision) => void;
}) {
  const theme = useTheme();
  const [fontsReady] = useFonts({ 'Poppins-Bold': Poppins_700Bold, 'Inter-Regular': Inter_400Regular });
  const { postId } = route.params;
  const [selected, setSelected] = useState(postId);
  const [showHelp, setShowHelp] = useState(false);
  const [confirmDecline, setConfirmDecline] = useState<string[] | null>(null);
  useEffect(() => {
    setSelected(postId);
    setConfirmDecline(null);
  }, [postId]);

  const pending = items.filter((item) => item.status === 'pending');
  const item = selected ? items.find((row) => row.postId === selected && row.status !== 'declined') : pending[0];
  const pendingItem = item?.status === 'pending';
  const age = item ? tagAge(item.createdAt) : '';
  const bold = fontsReady && styles.bold;
  const regular = fontsReady && styles.regular;

  const header = (
    <View style={styles.content}>
      {showHelp ? (
        <Text style={[styles.body, regular, { color: theme.textMuted }]}>
          Approval adds the post to the Tagged tab on your profile. Declining removes your tag from the post.
        </Text>
      ) : null}
      {item ? (
        <>
          <View style={[styles.notice, { backgroundColor: theme.tagNotice }]}>
            <Text style={[styles.cardTitle, bold, { color: theme.text }]}>You were tagged</Text>
            <Text style={[styles.body, regular, { color: theme.text }]}>
              @{item.username} tagged you in their post{age ? ` · ${age}` : ''}
            </Text>
          </View>
          <View style={[styles.notice, styles.lockNotice, { backgroundColor: theme.surface }]}>
            <Text accessible={false} style={styles.lockIcon}>{pendingItem ? '🔒' : '✓'}</Text>
            <View style={styles.noticeCopy}>
              <Text style={[styles.cardTitle, bold, { color: theme.text }]}>
                {pendingItem ? 'Tagged post is hidden until approved' : 'Tag approved'}
              </Text>
              <Text style={[styles.body, regular, { color: theme.text }]}>
                {pendingItem
                  ? 'The post will not be visible on your profile until you approve this tag.'
                  : 'This post can now appear in the Tagged tab on your profile.'}
              </Text>
            </View>
          </View>
          {selected && item.previewUrl ? (
            <Image
              accessibilityLabel={pendingItem ? 'Blurred tagged post preview' : 'Approved tagged post preview'}
              source={toImageSource(item.previewUrl)}
              blurRadius={pendingItem ? 24 : 0}
              resizeMode="cover"
              style={[styles.preview, { backgroundColor: theme.skeleton }]}
            />
          ) : null}
          {pendingItem ? <TagApprovalButtons disabled={busy || !!confirmDecline} fontsReady={fontsReady}
            onDecision={(decision) => {
              setSelected(item.postId);
              onDecision([item.tagId], decision);
            }}
          /> : null}
        </>
      ) : selected && !loading && !error ? (
        <Text style={[styles.body, regular, { color: theme.textMuted }]}>This tag is no longer available.</Text>
      ) : null}
      {confirmDecline ? (
        <View style={styles.content}>
          <Text style={[styles.body, regular, { color: theme.text }]}>
            Remove all {confirmDecline.length} selected tags from their posts?
          </Text>
          <TouchableOpacity accessibilityRole="button" onPress={() => {
            onDecision(confirmDecline, 'declined');
            setConfirmDecline(null);
          }} style={styles.touch}>
            <Text style={[styles.body, bold, { color: theme.danger }]}>Confirm Decline All</Text>
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" onPress={() => setConfirmDecline(null)} style={styles.touch}>
            <Text style={[styles.body, bold, { color: theme.text }]}>Cancel</Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView edges={['top', 'bottom']} style={[styles.screen, { backgroundColor: theme.background }]}>
      <View style={styles.nav}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back" onPress={onBack} style={styles.touch}>
          <Text style={[styles.glyph, { color: theme.text }]}>‹</Text>
        </TouchableOpacity>
        <Text accessibilityRole="header" style={[styles.title, bold, { color: theme.text }]}>Tag Approval</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="About tag approval" accessibilityState={{ expanded: showHelp }} onPress={() => setShowHelp((value) => !value)} style={styles.touch}>
          <Text style={[styles.help, { color: theme.text, borderColor: theme.text }]}>?</Text>
        </TouchableOpacity>
      </View>
      <PendingTagsScreen
        items={pending} header={header} fontsReady={fontsReady} loading={loading} busy={busy || !!confirmDecline}
        error={error} onOpen={setSelected} onRefresh={onRefresh}
        onDecideAll={(decision) => {
          const ids = pending.map((row) => row.tagId);
          if (decision === 'declined') setConfirmDecline(ids);
          else onDecision(ids, decision);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8 },
  touch: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  glyph: { fontSize: 36, lineHeight: 40 },
  help: { fontSize: 18, fontWeight: '700', textAlign: 'center', borderWidth: 2, width: 26, height: 26, borderRadius: 13 },
  title: { fontSize: 22, fontWeight: '700', textAlign: 'center' },
  content: { gap: 14 },
  notice: { padding: 14, borderRadius: 12, gap: 4 },
  lockNotice: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  noticeCopy: { flex: 1, gap: 3 },
  lockIcon: { fontSize: 20 },
  cardTitle: { fontSize: 18, fontWeight: '700' },
  body: { fontSize: 15 },
  preview: { width: '100%', aspectRatio: 1.3, borderRadius: 12 },
  bold: { fontFamily: 'Poppins-Bold', fontWeight: 'normal' },
  regular: { fontFamily: 'Inter-Regular' },
});
