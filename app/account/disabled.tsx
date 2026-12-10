import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { fetchAccountStatus, signOut } from '@/lib/api';
import type { AccountStatus } from '@/lib/api';
import { useTheme } from '@/lib/theme';

export default function AccountDisabledScreen() {
  const theme = useTheme(), router = useRouter();
  const [status, setStatus] = useState<AccountStatus | null>(null);
  const [loading, setLoading] = useState(true), [error, setError] = useState('');
  const load = useCallback(async () => {
    setLoading(true);
    try { const next = await fetchAccountStatus(); setStatus(next); setError(''); if (!next.disabled) router.replace('/home'); }
    catch (e: any) { setError(e?.message || 'Could not load account status.'); }
    finally { setLoading(false); }
  }, [router]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  const logout = async () => { await signOut(); router.replace('/'); };
  const date = status?.expires_at ? new Date(status.expires_at).toLocaleString() : 'No scheduled end date';
  return <SafeAreaView style={[s.screen,{backgroundColor:theme.background}]}>
    <ScrollView contentContainerStyle={s.body}>
      <View style={[s.lock,{backgroundColor:theme.surface,borderColor:theme.border}]}><Text style={s.lockIcon}>🔒</Text></View>
      <Text style={[s.eyebrow,{color:theme.danger}]}>ACCOUNT ACCESS RESTRICTED</Text>
      <Text style={[s.title,{color:theme.text}]}>Your account is disabled</Text>
      <Text style={[s.copy,{color:theme.textMuted}]}>You cannot use normal Esogram features while this restriction is active. You can review the reason and submit an appeal below.</Text>
      {loading ? <ActivityIndicator color={theme.accent} style={{margin:24}}/> : error ? <Text style={{color:theme.danger,marginVertical:14}}>{error}</Text> : <>
        <View style={[s.card,{backgroundColor:theme.surface,borderColor:theme.border}]}>
          <Text style={[s.label,{color:theme.textMuted}]}>RESTRICTION TYPE</Text>
          <Text style={[s.value,{color:theme.text}]}>{status?.status === 'permanent' ? 'Permanent disablement' : status?.status === 'temporary' ? 'Temporary suspension' : 'Account active'}</Text>
          <Text style={[s.label,{color:theme.textMuted,marginTop:16}]}>REASON</Text>
          <Text style={[s.copy,{color:theme.text}]}>{status?.reason || 'No reason was supplied.'}</Text>
          <Text style={[s.label,{color:theme.textMuted,marginTop:16}]}>RESTRICTION ENDS</Text>
          <Text style={[s.value,{color:theme.text}]}>{date}</Text>
          {!!status?.appeal && <><Text style={[s.label,{color:theme.textMuted,marginTop:16}]}>APPEAL STATUS</Text><Text style={[s.value,{color:theme.text}]}>{status.appeal.status.toUpperCase()}</Text></>}
        </View>
        {status?.appeal?.status === 'pending' ? <Pressable onPress={()=>router.push('/account/disabled/status')} style={[s.primary,{backgroundColor:theme.accent}]}><Text style={s.primaryText}>View appeal status</Text></Pressable> :
          <Pressable onPress={()=>router.push('/account/disabled/appeal')} style={[s.primary,{backgroundColor:theme.accent}]}><Text style={s.primaryText}>Submit an appeal</Text></Pressable>}
        <Pressable onPress={()=>router.push('/account/disabled/learn')} style={[s.secondary,{borderColor:theme.border}]}><Text style={{color:theme.text,fontWeight:'800'}}>Learn about account restrictions</Text></Pressable>
        <Pressable onPress={load} style={s.link}><Text style={{color:theme.accent,fontWeight:'800'}}>Refresh account status</Text></Pressable>
      </>}
      <Pressable onPress={logout} style={s.link}><Text style={{color:theme.textMuted,fontWeight:'700'}}>Log out</Text></Pressable>
    </ScrollView>
  </SafeAreaView>;
}
const s=StyleSheet.create({screen:{flex:1},body:{padding:22,paddingBottom:40,alignItems:'stretch'},lock:{width:112,height:112,borderRadius:56,borderWidth:1,alignSelf:'center',alignItems:'center',justifyContent:'center',marginTop:26,marginBottom:24},lockIcon:{fontSize:48},eyebrow:{fontSize:10,fontWeight:'900',letterSpacing:1.6,textAlign:'center'},title:{fontSize:28,fontWeight:'900',textAlign:'center',marginTop:10},copy:{fontSize:14,lineHeight:21,marginTop:9},card:{borderWidth:1,borderRadius:16,padding:16,marginTop:24},label:{fontSize:10,fontWeight:'900',letterSpacing:1.1},value:{fontSize:15,fontWeight:'800',marginTop:6},primary:{minHeight:50,borderRadius:12,alignItems:'center',justifyContent:'center',marginTop:18},primaryText:{color:'#fff',fontWeight:'900',fontSize:14},secondary:{minHeight:48,borderWidth:1,borderRadius:12,alignItems:'center',justifyContent:'center',marginTop:10},link:{alignItems:'center',padding:15,marginTop:4}});
