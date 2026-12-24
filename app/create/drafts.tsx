import { Ionicons } from '@expo/vector-icons';
import { randomUUID } from 'expo-crypto';
import { Image } from 'expo-image';
import * as VideoThumbnails from 'expo-video-thumbnails';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { goBack } from '@/utils/navigation';
import { openCreateCamera, resumeSharedEditorDraft } from '@/src/navigation/createFlow';
import { timelineDuration } from '@/src/store/editorStore';
import { formatDuration } from '@/src/utils/format';
import { readWebFilmstrip } from '@/src/screens/TikTokStyleEditor/webFilmstrip';
import { removeDraft, useProjects } from '@/src/screens/TikTokStyleEditor/DraftPill';
import { draftMediaUri, loadSharedEditorDraft, saveSharedEditorDraft, type Project, type SharedEditorDraft } from '@/src/screens/TikTokStyleEditor/editorDraft';

function dateLabel(timestamp: number) {
  if (!timestamp) return 'Earlier';
  const date = new Date(timestamp);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  const day = date.toDateString() === today.toDateString() ? 'Today' :
    date.toDateString() === yesterday.toDateString() ? 'Yesterday' : date.toLocaleDateString();
  return day + ', ' + date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

function Thumbnail({ item }: { item: Project }) {
  const [image, setImage] = useState<string>();
  const first = item.clips[0];
  const uri = item.cover?.uri || first?.uri;
  const video = !item.cover && first?.type === 'video';
  useEffect(() => {
    const controller = new AbortController();
    let local: string | undefined;
    setImage(undefined);
    void (async () => {
      local = await draftMediaUri(uri);
      if (controller.signal.aborted) {
        if (local !== uri && webBlob(local)) URL.revokeObjectURL(local);
        return;
      }
      const thumbnail = !video ? local : Platform.OS === 'web'
        ? (await readWebFilmstrip(local, [first.start], controller.signal))[0]
        : (await VideoThumbnails.getThumbnailAsync(local, { time: first.start * 1000, quality: 0.55 })).uri;
      if (!controller.signal.aborted) setImage(thumbnail);
    })().catch(() => {});
    return () => {
      controller.abort();
      if (local && local !== uri && webBlob(local)) URL.revokeObjectURL(local);
    };
  }, [uri, video, first?.start]);
  return image ? <Image source={{ uri: image }} style={StyleSheet.absoluteFill} contentFit="cover" />
    : <Ionicons name={video ? 'videocam-outline' : 'image-outline'} color="#999" size={32} />;
}
const webBlob = (uri: string) => Platform.OS === 'web' && uri.startsWith('blob:');

type Props = { embedded?: boolean; close: () => void; resume: (draft: SharedEditorDraft) => void };
export function DraftList({ embedded, close, resume }: Props) {
  const { projects, owner, username, failed, loading } = useProjects();
  const [editing, setEditing] = useState(false);
  const [ids, setIds] = useState<string[]>([]);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const reset = () => { setEditing(false); setIds([]); setConfirm(false); setError(''); };
  const toggle = (id: string) => setIds(old => old.includes(id) ? old.filter(x => x !== id) : [...old, id]);
  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try { await action(); reset(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not open draft.'); }
    finally { setBusy(false); }
  };
  const apply = (remove: boolean) => run(async () => {
    for (const item of projects.filter(p => ids.includes(p.draftId))) {
      if (remove) await removeDraft(owner, username, item.draftId);
      else await saveSharedEditorDraft(owner, { ...item, draftId: undefined, publishKey: randomUUID() }, username);
    }
  });
  return <SafeAreaView style={styles.page}>
    <View style={styles.header}>
      <Pressable accessibilityLabel="Back" accessibilityRole="button" disabled={busy} onPress={close} style={styles.button}>
        <Ionicons name="chevron-back" size={26} color="white" />
      </Pressable>
      <Text style={styles.title}>Drafts ({projects.length})</Text>
      <Pressable accessibilityRole="button" disabled={busy} onPress={() => editing ? reset() : setEditing(true)} style={styles.button}>
        <Text style={styles.label}>{editing ? 'Done' : 'Edit'}</Text>
      </Pressable>
    </View>
    {failed || error ? <Text accessibilityRole="alert" style={styles.error}>{error || 'Could not load drafts.'}</Text> : null}
    {busy || (loading && !failed) ? <ActivityIndicator color="white" /> : null}
    <FlatList data={projects} numColumns={2} keyExtractor={item => item.draftId}
      contentContainerStyle={{ paddingHorizontal: 10, paddingBottom: 24 }} initialNumToRender={6}
      ListEmptyComponent={!loading && !failed ? <View style={styles.empty}>
        <Text style={styles.title}>No drafts yet</Text>
        <Pressable accessibilityRole="button" style={styles.action} onPress={embedded ? close : () => openCreateCamera()}>
          <Text style={styles.title}>Create</Text>
        </Pressable>
      </View> : null}
      renderItem={({ item }) => {
        const selected = ids.includes(item.draftId);
        const video = item.clips.some(c => c.type === 'video');
        const type = item.storyMode ? 'Story' : video ? 'Video ' + formatDuration(timelineDuration(item.clips, item.speed)) : 'Photo';
        const date = dateLabel(item.updatedAt);
        return <Pressable accessibilityRole="button" accessibilityLabel={type + ', ' + date}
          disabled={busy || confirm} accessibilityState={{ selected }} style={styles.cell}
          onLongPress={() => { setEditing(true); toggle(item.draftId); }}
          onPress={() => editing ? toggle(item.draftId) : void run(async () => resume(await loadSharedEditorDraft(item)))}>
          <View style={[styles.card, selected && styles.selected]}>
            <Thumbnail item={item} />
            <View style={styles.badge}>
              <Ionicons name={item.storyMode ? 'time-outline' : video ? 'play' : 'image-outline'} color="white" size={15} />
              <Text style={styles.label}>{type}</Text>
            </View>
            {editing && <Ionicons style={styles.check} name={selected ? 'checkmark-circle' : 'ellipse-outline'} size={26} color="white" />}
          </View>
          <Text style={styles.date}>{date}</Text>
        </Pressable>;
      }} />
    {editing && ids.length > 0 && <View style={styles.header}>
      <Pressable accessibilityRole="button" disabled={busy} style={styles.action} onPress={() => confirm ? setConfirm(false) : void apply(false)}>
        <Text style={styles.label}>{confirm ? 'Cancel' : 'Duplicate'}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" disabled={busy} style={styles.action} onPress={() => confirm ? void apply(true) : setConfirm(true)}>
        <Text style={styles.error}>{confirm ? 'Confirm delete' : 'Delete draft'} ({ids.length})</Text>
      </Pressable>
    </View>}
  </SafeAreaView>;
}

export default function DraftsScreen() {
  return <DraftList close={() => goBack('/profile')} resume={draft => resumeSharedEditorDraft(draft)} />;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#0d0d10' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 10 },
  button: { minWidth: 48, minHeight: 48, justifyContent: 'center', alignItems: 'center' },
  action: { minHeight: 48, backgroundColor: '#242424', paddingHorizontal: 16, borderRadius: 14, justifyContent: 'center' },
  label: { color: 'white', fontSize: 15, fontWeight: '500' },
  title: { color: 'white', fontWeight: '700', fontSize: 19 },
  cell: { width: '50%', padding: 6 },
  card: { aspectRatio: 0.65, backgroundColor: '#242424', alignItems: 'center', justifyContent: 'center', borderRadius: 16, overflow: 'hidden' },
  selected: { borderWidth: 2, borderColor: '#ff335f' },
  badge: { position: 'absolute', bottom: 9, left: 7, flexDirection: 'row', gap: 4, alignItems: 'center', padding: 5, borderRadius: 8, backgroundColor: '#0009' },
  check: { position: 'absolute', top: 10, right: 10, backgroundColor: '#0007', borderRadius: 13 },
  date: { fontSize: 13, color: '#bbb', marginTop: 7, marginBottom: 10 },
  empty: { paddingTop: 80, gap: 18, alignItems: 'center' },
  error: { color: '#ff486b', textAlign: 'center', fontWeight: '600', padding: 6 },
});
