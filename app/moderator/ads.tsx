import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { apiRequest } from '@/lib/api';
import { pickMedia, uploadAdMedia, type PickedMedia } from '@/lib/uploads';
import { useTheme } from '@/lib/theme';

type Campaign = {
  id: string; title: string; description?: string | null; media_url: string;
  media_type: 'IMAGE' | 'VIDEO'; placement: string; status: string;
  cta_url: string; impressions: number; clicks: number; start_at?: string | null; end_at?: string | null;
};

export default function ModeratorAdsScreen() {
  const theme = useTheme();
  const [rows, setRows] = useState<Campaign[]>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [ctaUrl, setCtaUrl] = useState('');
  const [placement, setPlacement] = useState<'REELS' | 'FEED' | 'EXPLORE'>('REELS');
  const [startAt, setStartAt] = useState('');
  const [endAt, setEndAt] = useState('');
  const [media, setMedia] = useState<PickedMedia | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await apiRequest<{ ads: Campaign[] }>('/api/admin/ads');
      setRows(result.ads ?? []);
      setError('');
    } catch (e: any) { setError(e?.message || 'Could not load advertising campaigns.'); }
    finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const chooseMedia = async (kind: 'image' | 'video') => {
    try {
      const picked = await pickMedia(kind);
      if (picked) setMedia(picked);
    } catch (e: any) { setError(e?.message || 'Could not open media library.'); }
  };

  const publish = async () => {
    if (!title.trim() || !ctaUrl.trim() || !media) {
      setError('Add a title, advert media and destination link before publishing.');
      return;
    }
    setSaving(true); setError('');
    try {
      setUploading(true);
      const uploaded = await uploadAdMedia(media);
      if (uploaded.mocked) throw new Error('The Worker is not configured. Advert media was not uploaded.');
      setUploading(false);
      await apiRequest('/api/admin/ads', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(), description: description.trim(), mediaUrl: uploaded.url,
          mediaType: media.kind === 'video' ? 'VIDEO' : 'IMAGE', ctaUrl: ctaUrl.trim(),
          ctaType: 'LEARN_MORE', placement, startAt: startAt.trim() || undefined,
          endAt: endAt.trim() || undefined,
        }),
      });
      setTitle(''); setDescription(''); setCtaUrl(''); setStartAt(''); setEndAt(''); setMedia(null);
      await load();
      Alert.alert('Advert published', 'Your sponsored advert is now active and can be delivered in the selected placement.');
    } catch (e: any) { setError(e?.message || 'Could not publish advert.'); }
    finally { setSaving(false); setUploading(false); }
  };

  const changeStatus = async (ad: Campaign, status: 'ACTIVE' | 'PAUSED' | 'ENDED') => {
    try {
      await apiRequest('/api/admin/ads/' + encodeURIComponent(ad.id), { method: 'PATCH', body: JSON.stringify({ status }) });
      await load();
    } catch (e: any) { setError(e?.message || 'Could not update campaign.'); }
  };
  const remove = (ad: Campaign) => Alert.alert('Delete advert?', 'This removes the campaign and its uploaded media from the platform.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: async () => {
      try { await apiRequest('/api/admin/ads/' + encodeURIComponent(ad.id), { method: 'DELETE' }); await load(); }
      catch (e: any) { setError(e?.message || 'Could not delete advert.'); }
    } },
  ]);

  const field = (label: string, value: string, set: (value: string) => void, placeholder: string, multiline = false, keyboardType?: any) => (
    <View style={s.field}>
      <Text style={[s.label, { color: theme.text }]}>{label}</Text>
      <TextInput value={value} onChangeText={set} placeholder={placeholder} placeholderTextColor={theme.textMuted}
        autoCapitalize="none" keyboardType={keyboardType} multiline={multiline}
        style={[s.input, { color: theme.text, borderColor: theme.border, minHeight: multiline ? 82 : 48 }]} />
    </View>
  );

  return (
    <SafeAreaView style={[s.root, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        <Text style={[s.eyebrow, { color: theme.accent }]}>PLATFORM ADVERTISING</Text>
        <Text style={[s.title, { color: theme.text }]}>Ads Manager</Text>
        <Text style={[s.subtitle, { color: theme.textMuted }]}>Publish official sponsored campaigns without using your personal profile identity. Public viewers see a Sponsored label.</Text>

        <View style={[s.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={[s.section, { color: theme.text }]}>Create advert</Text>
          {field('Advert title', title, setTitle, 'e.g. Summer collection')}
          {field('Description', description, setDescription, 'Tell viewers about this advert', true)}
          {field('Destination URL (HTTPS)', ctaUrl, setCtaUrl, 'https://example.com', false, 'url')}
          <Text style={[s.label, { color: theme.text }]}>Placement</Text>
          <View style={s.choices}>
            {(['REELS', 'FEED', 'EXPLORE'] as const).map(value => (
              <Pressable key={value} onPress={() => setPlacement(value)} style={[s.choice, { borderColor: placement === value ? theme.accent : theme.border, backgroundColor: placement === value ? theme.accent : 'transparent' }]}>
                <Text style={{ color: placement === value ? '#FFFFFF' : theme.text, fontWeight: '800', fontSize: 12 }}>{value}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={[s.label, { color: theme.text, marginTop: 12 }]}>Campaign schedule (optional ISO date/time)</Text>
          {field('Start date', startAt, setStartAt, '2026-12-13T09:00:00Z')}
          {field('End date', endAt, setEndAt, '2026-12-20T23:59:00Z')}
          <View style={s.choices}>
            <Pressable onPress={() => chooseMedia('video')} style={[s.secondary, { borderColor: theme.border }]}>
              <Text style={{ color: theme.text, fontWeight: '700' }}>Choose video</Text>
            </Pressable>
            <Pressable onPress={() => chooseMedia('image')} style={[s.secondary, { borderColor: theme.border }]}>
              <Text style={{ color: theme.text, fontWeight: '700' }}>Choose image</Text>
            </Pressable>
          </View>
          {media ? <View style={s.mediaRow}>
            {media.kind === 'image' ? <Image source={{ uri: media.uri }} style={s.preview} /> : <View style={[s.preview, s.videoPreview]}><Text style={{ color: '#fff', fontWeight: '800' }}>VIDEO</Text></View>}
            <View style={{ flex: 1 }}><Text style={{ color: theme.text, fontWeight: '700' }}>{media.fileName}</Text><Text style={{ color: theme.textMuted, fontSize: 12 }}>{media.kind.toUpperCase()} · Selected for upload</Text></View>
            <Pressable onPress={() => setMedia(null)}><Text style={{ color: theme.danger, fontWeight: '700' }}>Remove</Text></Pressable>
          </View> : <Text style={[s.hint, { color: theme.textMuted }]}>Video limit: 60 MB and 60 seconds. Images: 8 MB maximum.</Text>}
          {!!error && <Text style={[s.error, { color: theme.danger }]}>{error}</Text>}
          <Pressable disabled={saving} onPress={publish} style={[s.primary, { backgroundColor: theme.accent, opacity: saving ? 0.65 : 1 }]}>
            {saving ? <ActivityIndicator color="#fff" /> : <Text style={s.primaryText}>{uploading ? 'Uploading media…' : 'Publish sponsored advert'}</Text>}
          </Pressable>
        </View>

        <View style={s.listHeader}>
          <Text style={[s.section, { color: theme.text }]}>Campaigns</Text>
          <Pressable onPress={load}><Text style={{ color: theme.accent, fontWeight: '800' }}>Refresh</Text></Pressable>
        </View>
        {loading ? <ActivityIndicator color={theme.accent} style={{ margin: 20 }} /> : rows.length === 0 ? <Text style={{ color: theme.textMuted }}>No platform adverts yet.</Text> : rows.map(ad => (
          <View key={ad.id} style={[s.campaign, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={{ flex: 1 }}>
              <Text style={[s.campaignTitle, { color: theme.text }]}>{ad.title}</Text>
              <Text style={[s.hint, { color: theme.textMuted }]}>{ad.placement} · {ad.media_type} · {ad.status}</Text>
              <Text style={[s.hint, { color: theme.textMuted }]}>{ad.impressions ?? 0} impressions · {ad.clicks ?? 0} clicks</Text>
            </View>
            {ad.status === 'ACTIVE' ? <Pressable onPress={() => changeStatus(ad, 'PAUSED')}><Text style={{ color: theme.accent, fontWeight: '800' }}>Pause</Text></Pressable> : <Pressable onPress={() => changeStatus(ad, 'ACTIVE')}><Text style={{ color: theme.accent, fontWeight: '800' }}>Activate</Text></Pressable>}
            <Pressable onPress={() => remove(ad)}><Text style={{ color: theme.danger, fontWeight: '800' }}>Delete</Text></Pressable>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 }, content: { padding: 18, paddingBottom: 42, gap: 12 },
  eyebrow: { fontSize: 10, fontWeight: '900', letterSpacing: 1.5 },
  title: { fontSize: 28, fontWeight: '900' }, subtitle: { fontSize: 13, lineHeight: 19, marginBottom: 8 },
  card: { borderWidth: 1, borderRadius: 16, padding: 15, gap: 11 },
  section: { fontSize: 17, fontWeight: '900' }, field: { gap: 6 },
  label: { fontSize: 12, fontWeight: '800' },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 11, fontSize: 14, textAlignVertical: 'top' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
  choice: { borderWidth: 1, borderRadius: 9, paddingVertical: 10, paddingHorizontal: 14 },
  secondary: { borderWidth: 1, borderRadius: 10, paddingVertical: 12, paddingHorizontal: 14, flex: 1, alignItems: 'center' },
  mediaRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 5 },
  preview: { width: 58, height: 58, borderRadius: 8, backgroundColor: '#222' },
  videoPreview: { alignItems: 'center', justifyContent: 'center' },
  hint: { fontSize: 11, lineHeight: 16 }, error: { fontSize: 12, lineHeight: 17 },
  primary: { minHeight: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  primaryText: { color: '#fff', fontWeight: '900', fontSize: 14 },
  listHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 16 },
  campaign: { borderWidth: 1, borderRadius: 12, padding: 13, flexDirection: 'row', alignItems: 'center', gap: 12 },
  campaignTitle: { fontSize: 14, fontWeight: '800' },
});
