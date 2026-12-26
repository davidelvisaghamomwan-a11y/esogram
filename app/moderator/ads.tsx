import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { apiRequest } from '@/lib/api';
import { pickMedia, uploadMedia, type PickedMedia } from '@/lib/uploads';
import { useTheme } from '@/lib/theme';

type Campaign = {
  id: string;
  title: string;
  description?: string | null;
  media_type: string;
  media_url: string;
  placement: string;
  placements?: string[];
  status: string;
  impressions: number;
  clicks: number;
  ctr: number;
  advertiser_label?: string | null;
  advertiser_avatar_url?: string | null;
  cta_url?: string | null;
  cta_type?: string | null;
};

type Placement = 'REELS' | 'FEED';

export default function AdminAdsManager() {
  const t = useTheme();
  const router = useRouter();
  const scrollRef = useRef<ScrollView>(null);
  const [rows, setRows] = useState<Campaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [ctaUrl, setCtaUrl] = useState('');
  const [placements, setPlacements] = useState<Placement[]>(['REELS']);
  const [media, setMedia] = useState<PickedMedia | null>(null);
  const [advertiserLabel, setAdvertiserLabel] = useState('');
  const [logo, setLogo] = useState<PickedMedia | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [removeLogo, setRemoveLogo] = useState(false);

  const editingRow = editingId ? rows.find((row) => row.id === editingId) : undefined;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest<{ ads: Campaign[] }>('/api/admin/ads');
      setRows(data.ads || []);
      setError('');
    } catch (e: any) {
      setError(e?.message || 'Could not load campaigns');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setDescription('');
    setCtaUrl('');
    setMedia(null);
    setAdvertiserLabel('');
    setLogo(null);
    setRemoveLogo(false);
    setPlacements(['REELS']);
  };

  const startEdit = (row: Campaign) => {
    const rowPlacements = (row.placements?.length ? row.placements : [row.placement])
      .filter((value): value is Placement => value === 'REELS' || value === 'FEED');
    setEditingId(row.id);
    setTitle(row.title || '');
    setDescription(row.description || '');
    setCtaUrl(row.cta_url || '');
    setAdvertiserLabel(row.advertiser_label || '');
    setPlacements(rowPlacements.length ? rowPlacements : ['REELS']);
    setMedia(null);
    setLogo(null);
    setRemoveLogo(false);
    setError('');
    requestAnimationFrame(() => scrollRef.current?.scrollTo({ y: 0, animated: true }));
  };

  const choose = async (kind: 'video' | 'image') => {
    try {
      const picked = await pickMedia(kind);
      if (picked) setMedia(picked);
    } catch (e: any) {
      Alert.alert('Media picker', e?.message || 'Could not select media');
    }
  };

  const chooseLogo = async () => {
    try {
      const picked = await pickMedia('image');
      if (picked) {
        setLogo(picked);
        setRemoveLogo(false);
      }
    } catch (e: any) {
      Alert.alert('Logo picker', e?.message || 'Could not select logo');
    }
  };

  const togglePlacement = (value: Placement) =>
    setPlacements((previous) => previous.includes(value) ? previous.filter((item) => item !== value) : [...previous, value]);

  const save = async () => {
    const editing = Boolean(editingId);
    if (!placements.length) {
      Alert.alert('Missing placement', 'Choose Reels, Home Feed, or both.');
      return;
    }
    if (!title.trim() || !ctaUrl.trim() || (!editing && !media)) {
      Alert.alert('Missing details', editing ? 'Add a title and destination link.' : 'Add a title, destination link and advert media.');
      return;
    }
    if (!/^https:\/\//i.test(ctaUrl.trim())) {
      Alert.alert('Invalid link', 'Use a full HTTPS destination link.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      let mediaPayload: Record<string, unknown> = {};
      if (media) {
        const uploaded = await uploadMedia(media);
        if (uploaded.mocked) throw new Error('The API is not configured; media was not uploaded to R2.');
        mediaPayload = {
          mediaKey: uploaded.key,
          mediaType: media.kind === 'video' ? 'VIDEO' : 'IMAGE',
        };
      }
      let logoPayload: Record<string, unknown> = {};
      if (logo) {
        const uploadedLogo = await uploadMedia(logo);
        if (uploadedLogo.mocked) throw new Error('The API is not configured; logo was not uploaded to R2.');
        logoPayload = { advertiserAvatarKey: uploadedLogo.key };
      } else if (editing && removeLogo) {
        logoPayload = { advertiserAvatarKey: '' };
      }
      const payload = {
        title: title.trim(),
        description: description.trim(),
        ctaUrl: ctaUrl.trim(),
        placement: placements.includes('REELS') ? 'REELS' : placements[0],
        placements,
        ...(editing ? {} : { ctaType: 'LEARN_MORE' }),
        advertiserLabel: advertiserLabel.trim() || 'Esogram',
        ...mediaPayload,
        ...logoPayload,
      };
      await apiRequest(editing ? `/api/admin/ads/${editingId}` : '/api/admin/ads', {
        method: editing ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      });
      resetForm();
      await load();
      Alert.alert(editing ? 'Updated' : 'Published', editing ? 'Campaign changes are live in feed and Reels.' : 'Your Esogram sponsored advert is now active.');
    } catch (e: any) {
      setError(e?.message || (editing ? 'Could not update advert' : 'Could not publish advert'));
    } finally {
      setBusy(false);
    }
  };

  const changeStatus = async (row: Campaign, status: 'ACTIVE' | 'PAUSED') => {
    try {
      await apiRequest('/api/admin/ads/' + row.id, { method: 'PATCH', body: JSON.stringify({ status }) });
      await load();
    } catch (e: any) {
      Alert.alert('Update failed', e?.message || 'Could not update campaign');
    }
  };

  const remove = async (row: Campaign) => {
    Alert.alert('Delete advert?', 'This removes the campaign and its uploaded media from R2.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await apiRequest('/api/admin/ads/' + row.id, { method: 'DELETE' });
            if (editingId === row.id) resetForm();
            await load();
          } catch (e: any) {
            Alert.alert('Delete failed', e?.message || 'Could not delete campaign');
          }
        },
      },
    ]);
  };

  const field = (value: string, set: (v: string) => void, placeholder: string, multiline = false) => (
    <TextInput
      value={value}
      onChangeText={set}
      placeholder={placeholder}
      placeholderTextColor={t.textMuted}
      multiline={multiline}
      style={[
        s.input,
        { color: t.text, borderColor: t.border, backgroundColor: t.surface },
        multiline && { minHeight: 78, textAlignVertical: 'top' },
      ]}
    />
  );

  const logoHint = logo
    ? logo.fileName
    : removeLogo
      ? 'Logo will be removed'
      : editingRow?.advertiser_avatar_url
        ? 'Current logo will be kept. Choose a file to replace it.'
        : 'Use the Esogram mark when no logo is selected';

  return (
    <SafeAreaView style={[s.root, { backgroundColor: t.background }]}>
      <ScrollView ref={scrollRef} contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
        <Pressable onPress={() => router.back()}>
          <Text style={{ color: t.accent, fontWeight: '700' }}>‹ Back to Moderator Center</Text>
        </Pressable>
        <Text style={[s.title, { color: t.text }]}>Esogram Ads Manager</Text>
        <Text style={[s.sub, { color: t.textMuted }]}>Publish sponsored videos and images without exposing your personal administrator profile.</Text>
        <View style={[s.panel, { backgroundColor: t.surface, borderColor: t.border }]}>
          <Text style={[s.heading, { color: t.text }]}>{editingId ? 'Edit campaign' : 'Create campaign'}</Text>
          {field(title, setTitle, 'Advert title')}
          {field(advertiserLabel, setAdvertiserLabel, 'Advertiser name (e.g. rizremit.official)')}
          {field(description, setDescription, 'Description (optional)', true)}
          {field(ctaUrl, setCtaUrl, 'Destination URL (https://...)')}
          <Text style={[s.label, { color: t.textMuted }]}>Advert media</Text>
          <View style={s.actions}>
            <Pressable onPress={() => choose('video')} style={[s.outline, { borderColor: t.border }]}>
              <Text style={{ color: t.text, fontWeight: '700' }}>Choose video</Text>
            </Pressable>
            <Pressable onPress={() => choose('image')} style={[s.outline, { borderColor: t.border }]}>
              <Text style={{ color: t.text, fontWeight: '700' }}>Choose image</Text>
            </Pressable>
          </View>
          <Text style={{ color: media ? t.text : t.textMuted, fontSize: 12, marginTop: 8 }}>
            {media ? media.fileName : editingId ? 'Keeping current advert media. Choose a file to replace it.' : 'No media selected'}
          </Text>
          <Text style={[s.label, { color: t.textMuted }]}>Advertiser logo (optional)</Text>
          <View style={s.actions}>
            <Pressable onPress={chooseLogo} style={[s.outline, { borderColor: t.border }]}>
              <Text style={{ color: t.text, fontWeight: '700' }}>Choose logo</Text>
            </Pressable>
            {editingId && editingRow?.advertiser_avatar_url && !removeLogo ? (
              <Pressable
                onPress={() => { setLogo(null); setRemoveLogo(true); }}
                style={[s.outline, { borderColor: t.danger }]}
              >
                <Text style={{ color: t.danger, fontWeight: '700' }}>Remove logo</Text>
              </Pressable>
            ) : null}
          </View>
          <Text style={{ color: logo || removeLogo ? t.text : t.textMuted, fontSize: 12, marginTop: 8 }}>{logoHint}</Text>
          <Text style={[s.label, { color: t.textMuted }]}>Placement (choose one or both)</Text>
          <View style={s.actions}>
            {(['REELS', 'FEED'] as const).map((x) => {
              const selected = placements.includes(x);
              return (
                <Pressable
                  key={x}
                  onPress={() => togglePlacement(x)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: selected }}
                  accessibilityLabel={x === 'REELS' ? 'Reels placement' : 'Home Feed placement'}
                  style={[s.choice, { borderColor: selected ? t.accent : t.border, backgroundColor: selected ? t.accent : t.background }]}
                >
                  <Text style={{ color: selected ? t.onAccent : t.text, fontWeight: '800' }}>{x === 'REELS' ? 'Reels' : 'Home Feed'}</Text>
                </Pressable>
              );
            })}
          </View>
          <View style={s.actions}>
            <Pressable disabled={busy} onPress={save} style={[s.primary, { backgroundColor: t.accent, opacity: busy ? 0.65 : 1 }]}>
              {busy ? <ActivityIndicator color={t.onAccent} /> : <Text style={{ color: t.onAccent, fontWeight: '900' }}>{editingId ? 'Save changes' : 'Publish advert'}</Text>}
            </Pressable>
            {editingId ? (
              <Pressable disabled={busy} onPress={resetForm} style={[s.outline, { borderColor: t.border }]}>
                <Text style={{ color: t.text, fontWeight: '800' }}>Cancel edit</Text>
              </Pressable>
            ) : null}
          </View>
          <Text style={[s.hint, { color: t.textMuted }]}>Feed campaigns show the advertiser name and logo in a post header with an Ad label. Choose Reels, Home Feed, or both to use the same advert in both places.</Text>
        </View>
        {!!error && <Text style={{ color: t.danger, marginVertical: 10 }}>{error}</Text>}
        <Text style={[s.heading, { color: t.text, marginTop: 22 }]}>Campaigns</Text>
        {loading ? <ActivityIndicator color={t.accent} style={{ margin: 20 }} /> : rows.length === 0 ? (
          <Text style={{ color: t.textMuted, marginTop: 10 }}>No Esogram campaigns yet.</Text>
        ) : rows.map((row) => (
          <View key={row.id} style={[s.card, { backgroundColor: t.surface, borderColor: t.border }]}>
            <View style={s.row}>
              <Text style={[s.cardTitle, { color: t.text, flex: 1 }]}>{row.title}</Text>
              <Text style={{ color: row.status === 'ACTIVE' ? t.accent : t.textMuted, fontSize: 11, fontWeight: '900' }}>{row.status}</Text>
            </View>
            <Text style={{ color: t.textMuted, fontSize: 12, marginTop: 5 }}>{row.advertiser_label || 'Esogram'} · {(row.placements?.length ? row.placements : [row.placement]).join(' + ')} · {row.media_type}</Text>
            {row.description ? (
              <Text style={{ color: t.textMuted, fontSize: 12, marginTop: 5 }} numberOfLines={2}>{row.description}</Text>
            ) : null}
            {row.cta_url ? (
              <Text style={{ color: t.textMuted, fontSize: 11, marginTop: 4 }} numberOfLines={1}>{row.cta_url}</Text>
            ) : null}
            <View style={s.metrics}>
              <Metric label="Impressions" value={row.impressions} />
              <Metric label="Clicks" value={row.clicks} />
              <Metric label="CTR" value={((row.ctr || 0) * 100).toFixed(2) + '%'} />
            </View>
            <View style={s.actions}>
              <Pressable onPress={() => startEdit(row)} style={[s.outline, { borderColor: t.border }]}>
                <Text style={{ color: t.accent, fontWeight: '800' }}>Edit</Text>
              </Pressable>
              <Pressable onPress={() => changeStatus(row, row.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE')} style={[s.outline, { borderColor: t.border }]}>
                <Text style={{ color: t.accent, fontWeight: '800' }}>{row.status === 'ACTIVE' ? 'Pause' : 'Activate'}</Text>
              </Pressable>
              <Pressable onPress={() => remove(row)} style={[s.outline, { borderColor: t.danger }]}>
                <Text style={{ color: t.danger, fontWeight: '800' }}>Delete</Text>
              </Pressable>
            </View>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

function Metric({ label, value }: { label: string; value: any }) {
  const t = useTheme();
  return (
    <View style={{ flex: 1 }}>
      <Text style={{ color: t.text, fontSize: 18, fontWeight: '900' }}>{value ?? 0}</Text>
      <Text style={{ color: t.textMuted, fontSize: 10 }}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  body: { padding: 16, paddingBottom: 48 },
  title: { fontSize: 27, fontWeight: '900', marginTop: 14 },
  sub: { fontSize: 13, lineHeight: 19, marginTop: 6, marginBottom: 16 },
  panel: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 10 },
  heading: { fontSize: 17, fontWeight: '900' },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 11, fontSize: 14, minHeight: 46 },
  label: { fontSize: 11, fontWeight: '800', marginTop: 4 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
  outline: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 13, paddingVertical: 11, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  choice: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 11 },
  primary: { flex: 1, minHeight: 48, borderRadius: 11, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  hint: { fontSize: 11, lineHeight: 16, marginTop: 2 },
  card: { borderWidth: 1, borderRadius: 14, padding: 14, marginTop: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { fontSize: 14, fontWeight: '900' },
  metrics: { flexDirection: 'row', gap: 8, marginTop: 14, marginBottom: 8 },
});
