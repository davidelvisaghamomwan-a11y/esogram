import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { apiRequest } from '@/lib/api';
import { pickMedia, uploadMedia, type PickedMedia } from '@/lib/uploads';
import { useTheme } from '@/lib/theme';

type Campaign = { id:string; title:string; description?:string|null; media_type:string; media_url:string; placement:string; placements?:string[]; status:string; impressions:number; clicks:number; ctr:number; advertiser_label?:string|null; advertiser_avatar_url?:string|null };
export default function AdminAdsManager() {
  const t=useTheme(), router=useRouter();
  const [rows,setRows]=useState<Campaign[]>([]), [loading,setLoading]=useState(true), [busy,setBusy]=useState(false), [error,setError]=useState('');
  const [title,setTitle]=useState(''), [description,setDescription]=useState(''), [ctaUrl,setCtaUrl]=useState(''), [placements,setPlacements]=useState<('REELS'|'FEED')[]>(['REELS']), [media,setMedia]=useState<PickedMedia|null>(null);
  const [advertiserLabel,setAdvertiserLabel]=useState(''), [logo,setLogo]=useState<PickedMedia|null>(null);
  const load=useCallback(async()=>{setLoading(true);try{const data=await apiRequest<{ads:Campaign[]}>('/api/admin/ads');setRows(data.ads||[]);setError('');}catch(e:any){setError(e?.message||'Could not load campaigns');}finally{setLoading(false);}},[]);
  useFocusEffect(useCallback(()=>{load();},[load]));
  const choose=async(kind:'video'|'image')=>{try{const picked=await pickMedia(kind);if(picked)setMedia(picked);}catch(e:any){Alert.alert('Media picker',e?.message||'Could not select media');}};
  const chooseLogo=async()=>{try{const picked=await pickMedia('image');if(picked)setLogo(picked);}catch(e:any){Alert.alert('Logo picker',e?.message||'Could not select logo');}};
  const togglePlacement=(value:'REELS'|'FEED')=>setPlacements(previous=>previous.includes(value)?previous.filter(item=>item!==value):[...previous,value]);
  const publish=async()=>{
    if(!placements.length){Alert.alert('Missing placement','Choose Reels, Home Feed, or both.');return;}
    if(!title.trim()||!ctaUrl.trim()||!media){Alert.alert('Missing details','Add a title, destination link and advert media.');return;}
    if(!/^https:\/\//i.test(ctaUrl.trim())){Alert.alert('Invalid link','Use a full HTTPS destination link.');return;}
    setBusy(true);setError('');
    try{
      const uploaded=await uploadMedia(media);
      if(uploaded.mocked)throw new Error('The API is not configured; media was not uploaded to R2.');
      const uploadedLogo=logo?await uploadMedia(logo):null;
      if(uploadedLogo?.mocked)throw new Error('The API is not configured; logo was not uploaded to R2.');
      await apiRequest('/api/admin/ads',{method:'POST',body:JSON.stringify({title:title.trim(),description:description.trim(),ctaUrl:ctaUrl.trim(),mediaKey:uploaded.key,mediaType:media.kind==='video'?'VIDEO':'IMAGE',placement:placements.includes('REELS')?'REELS':placements[0],placements,ctaType:'LEARN_MORE',advertiserLabel:advertiserLabel.trim()||'Esogram',advertiserAvatarKey:uploadedLogo?.key||undefined})});
      setTitle('');setDescription('');setCtaUrl('');setMedia(null);setAdvertiserLabel('');setLogo(null);setPlacements(['REELS']);await load();Alert.alert('Published','Your Esogram sponsored advert is now active.');
    }catch(e:any){setError(e?.message||'Could not publish advert');}finally{setBusy(false);}
  };
  const changeStatus=async(row:Campaign,status:'ACTIVE'|'PAUSED')=>{try{await apiRequest('/api/admin/ads/'+row.id,{method:'PATCH',body:JSON.stringify({status})});await load();}catch(e:any){Alert.alert('Update failed',e?.message||'Could not update campaign');}};
  const remove=async(row:Campaign)=>{Alert.alert('Delete advert?', 'This removes the campaign and its uploaded media from R2.',[{text:'Cancel',style:'cancel'},{text:'Delete',style:'destructive',onPress:async()=>{try{await apiRequest('/api/admin/ads/'+row.id,{method:'DELETE'});await load();}catch(e:any){Alert.alert('Delete failed',e?.message||'Could not delete campaign');}}}]);};
  const field=(value:string,set:(v:string)=>void,placeholder:string,multiline=false)=><TextInput value={value} onChangeText={set} placeholder={placeholder} placeholderTextColor={t.textMuted} multiline={multiline} style={[s.input,{color:t.text,borderColor:t.border,backgroundColor:t.surface},multiline&&{minHeight:78,textAlignVertical:'top'}]}/>;
  return <SafeAreaView style={[s.root,{backgroundColor:t.background}]}><ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
    <Pressable onPress={()=>router.back()}><Text style={{color:t.accent,fontWeight:'700'}}>‹ Back to Moderator Center</Text></Pressable>
    <Text style={[s.title,{color:t.text}]}>Esogram Ads Manager</Text>
    <Text style={[s.sub,{color:t.textMuted}]}>Publish sponsored videos and images without exposing your personal administrator profile.</Text>
    <View style={[s.panel,{backgroundColor:t.surface,borderColor:t.border}]}>
      <Text style={[s.heading,{color:t.text}]}>Create campaign</Text>
      {field(title,setTitle,'Advert title')}
      {field(advertiserLabel,setAdvertiserLabel,'Advertiser name (e.g. rizremit.official)')}
      {field(description,setDescription,'Description (optional)',true)}
      {field(ctaUrl,setCtaUrl,'Destination URL (https://...)')}
      <Text style={[s.label,{color:t.textMuted}]}>Advert media</Text>
      <View style={s.actions}>
        <Pressable onPress={()=>choose('video')} style={[s.outline,{borderColor:t.border}]}><Text style={{color:t.text,fontWeight:'700'}}>Choose video</Text></Pressable>
        <Pressable onPress={()=>choose('image')} style={[s.outline,{borderColor:t.border}]}><Text style={{color:t.text,fontWeight:'700'}}>Choose image</Text></Pressable>
      </View>
      <Text style={{color:media?t.text:t.textMuted,fontSize:12,marginTop:8}}>{media?media.fileName:'No media selected'}</Text>
      <Text style={[s.label,{color:t.textMuted}]}>Advertiser logo (optional)</Text>
      <View style={s.actions}><Pressable onPress={chooseLogo} style={[s.outline,{borderColor:t.border}]}><Text style={{color:t.text,fontWeight:'700'}}>Choose logo</Text></Pressable></View>
      <Text style={{color:logo?t.text:t.textMuted,fontSize:12,marginTop:8}}>{logo?logo.fileName:'Use the Esogram mark when no logo is selected'}</Text>
      <Text style={[s.label,{color:t.textMuted}]}>Placement (choose one or both)</Text>
      <View style={s.actions}>{(['REELS','FEED'] as const).map(x=>{const selected=placements.includes(x);return <Pressable key={x} onPress={()=>togglePlacement(x)} accessibilityRole="checkbox" accessibilityState={{checked:selected}} accessibilityLabel={x==='REELS'?'Reels placement':'Home Feed placement'} style={[s.choice,{borderColor:selected?t.accent:t.border,backgroundColor:selected?t.accent:t.background}]}><Text style={{color:selected?t.onAccent:t.text,fontWeight:'800'}}>{x==='REELS'?'Reels':'Home Feed'}</Text></Pressable>;})}</View>
      <Pressable disabled={busy} onPress={publish} style={[s.primary,{backgroundColor:t.accent,opacity:busy?0.65:1}]}>{busy?<ActivityIndicator color={t.onAccent}/>:<Text style={{color:t.onAccent,fontWeight:'900'}}>Publish advert</Text>}</Pressable>
      <Text style={[s.hint,{color:t.textMuted}]}>Feed campaigns show the advertiser name and logo in a post header with an Ad label. Choose Reels, Home Feed, or both to use the same advert in both places.</Text>
    </View>
    {!!error&&<Text style={{color:t.danger,marginVertical:10}}>{error}</Text>}
    <Text style={[s.heading,{color:t.text,marginTop:22}]}>Campaigns</Text>
    {loading?<ActivityIndicator color={t.accent} style={{margin:20}}/>:rows.length===0?<Text style={{color:t.textMuted,marginTop:10}}>No Esogram campaigns yet.</Text>:rows.map(row=><View key={row.id} style={[s.card,{backgroundColor:t.surface,borderColor:t.border}]}>
      <View style={s.row}><Text style={[s.cardTitle,{color:t.text,flex:1}]}>{row.title}</Text><Text style={{color:row.status==='ACTIVE'?t.accent:t.textMuted,fontSize:11,fontWeight:'900'}}>{row.status}</Text></View>
      <Text style={{color:t.textMuted,fontSize:12,marginTop:5}}>{row.advertiser_label||'Esogram'} · {(row.placements?.length?row.placements:[row.placement]).join(' + ')} · {row.media_type}</Text>
      <View style={s.metrics}><Metric label="Impressions" value={row.impressions}/><Metric label="Clicks" value={row.clicks}/><Metric label="CTR" value={((row.ctr||0)*100).toFixed(2)+'%'}/></View>
      <View style={s.actions}>
        <Pressable onPress={()=>changeStatus(row,row.status==='ACTIVE'?'PAUSED':'ACTIVE')} style={[s.outline,{borderColor:t.border}]}><Text style={{color:t.accent,fontWeight:'800'}}>{row.status==='ACTIVE'?'Pause':'Activate'}</Text></Pressable>
        <Pressable onPress={()=>remove(row)} style={[s.outline,{borderColor:t.danger}]}><Text style={{color:t.danger,fontWeight:'800'}}>Delete</Text></Pressable>
      </View>
    </View>)}
  </ScrollView></SafeAreaView>;
}
function Metric({label,value}:{label:string;value:any}){const t=useTheme();return <View style={{flex:1}}><Text style={{color:t.text,fontSize:18,fontWeight:'900'}}>{value??0}</Text><Text style={{color:t.textMuted,fontSize:10}}>{label}</Text></View>}
const s=StyleSheet.create({root:{flex:1},body:{padding:16,paddingBottom:48},title:{fontSize:27,fontWeight:'900',marginTop:14},sub:{fontSize:13,lineHeight:19,marginTop:6,marginBottom:16},panel:{borderWidth:1,borderRadius:16,padding:14,gap:10},heading:{fontSize:17,fontWeight:'900'},input:{borderWidth:1,borderRadius:10,paddingHorizontal:12,paddingVertical:11,fontSize:14,minHeight:46},label:{fontSize:11,fontWeight:'800',marginTop:4},actions:{flexDirection:'row',flexWrap:'wrap',gap:8,marginTop:6},outline:{borderWidth:1,borderRadius:10,paddingHorizontal:13,paddingVertical:11},choice:{borderWidth:1,borderRadius:10,paddingHorizontal:16,paddingVertical:11},primary:{minHeight:48,borderRadius:11,alignItems:'center',justifyContent:'center',marginTop:6},hint:{fontSize:11,lineHeight:16,marginTop:2},card:{borderWidth:1,borderRadius:14,padding:14,marginTop:10},row:{flexDirection:'row',alignItems:'center',gap:8},cardTitle:{fontSize:14,fontWeight:'900'},metrics:{flexDirection:'row',gap:8,marginTop:14,marginBottom:8}});