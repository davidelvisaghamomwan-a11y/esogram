import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { TagApprovalScreen } from '@/screens/TagApprovalScreen';
import { decideTags, loadPendingTags } from '@/lib/tagApprovalApi';
import { useProfileStore } from '@/store/profileStore';
import { useNotificationStore } from '@/store/notificationStore';
import type { TagApprovalItem, TagDecision } from '@/types/TagApproval';
import { goBack } from '@/utils/navigation';

export default function TagApprovalRoute() {
  const account = useProfileStore((state) => state.me);
  return <TagApprovalForAccount key={account} account={account} />;
}

function TagApprovalForAccount({ account }: { account: string }) {
  const { postId } = useLocalSearchParams<{ postId?: string }>();
  const [items, setItems] = useState<TagApprovalItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);

  useFocusEffect(useCallback(() => {
    // Refresh changes trigger a new request while this screen is focused.
    void refresh;
    let active = true;
    setLoading(true);
    setError(null);
    void loadPendingTags(postId).then((rows) => {
      if (active && useProfileStore.getState().me === account) setItems(rows);
    }).catch(() => {
      if (active) setError('Could not load pending tags. Pull down to retry.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [account, postId, refresh]));

  const decide = async (tagIds: string[], status: TagDecision) => {
    if (busy || loading || tagIds.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      await decideTags(tagIds, status);
      if (useProfileStore.getState().me !== account) return;
      setItems((rows) => rows.map((row) => tagIds.includes(row.tagId) ? { ...row, status } : row));
      if (status === 'declined') void useNotificationStore.getState().refresh();
    } catch {
      setError('Could not update tags. Pull down to refresh and try again.');
    } finally {
      setBusy(false);
    }
  };
  return <TagApprovalScreen route={{ params: { postId } }} items={items} loading={loading} error={error} busy={busy}
    onBack={() => goBack('/notifications')} onRefresh={() => setRefresh((value) => value + 1)} onDecision={(ids, status) => void decide(ids, status)} />;
}
