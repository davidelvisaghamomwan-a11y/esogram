import { useCallback,useState } from 'react';
import { ActivityIndicator,Pressable,ScrollView,StyleSheet,Text,View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect,useRouter } from 'expo-router';
import { fetchAccountStatus } from '@/lib/api';
import type { AccountStatus } from '@/lib/api';
import { useTheme } from '@/lib/theme';
export default function AppealStatusScreen(){
 const t=useTheme(),router=useRouter();const [data,setData]=useState<AccountStatus|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const load=useCallback(async()=>{setLoading(true);try{setData(await fetchAccountStatus());setError('')}catch(e:any){setError(e?.message||'Could not refresh status')}finally{setLoading(false)}},[]);
 useFocusEffect(useCallback(()=>{void load()},[load]));
 const appeal=data?.appeal;
 return <SafeAreaView style={[s.screen,{backgroundColor:t.background}]}><ScrollView contentContainerStyle={s.body}>
  <Pressable onPress={()=>router.back()}><Text style={{color:t.accent,fontWeight:'800'}}>‹ Back</Text></Pressable>
  <Text style={[s.title,{color:t.text}]}>Appeal status</Text>
  {loading?<ActivityIndicator color={t.accent} style={{margin:24}}/>:error?<Text style={{color:t.danger,marginTop:18}}>{error}</Text>:!appeal?<Text style={{color:t.textMuted,marginTop:18}}>No appeal has been submitted for this restriction yet.</Text>:<>
   <View style={[s.card,{backgroundColor:t.surface,borderColor:t.border}]}>
    <Text style={{color:t.textMuted,fontSize:10,fontWeight:'900',letterSpacing:1}}>CURRENT DECISION</Text>
    <Text style={[s.status,{color:appeal.status==='approved'?'#16A34A':appeal.status==='rejected'?t.danger:'#D69E00'}]}>{appeal.status.toUpperCase()}</Text>
    <Text style={{color:t.textMuted,fontSize:12,marginTop:8}}>Submitted: {new Date(appeal.created_at).toLocaleString()}</Text>
    {appeal.reviewed_at&&<Text style={{color:t.textMuted,fontSize:12,marginTop:5}}>Reviewed: {new Date(appeal.reviewed_at).toLocaleString()}</Text>}
    {!!appeal.review_note&&<Text style={{color:t.text,fontSize:13,lineHeight:19,marginTop:14}}>Moderator note: {appeal.review_note}</Text>}
   </View>
   <View style={s.timeline}><Text style={{color:t.text,fontWeight:'800'}}>Appeal submitted</Text><Text style={{color:t.textMuted,fontSize:12,marginTop:4}}>Your request and supporting documents were received.</Text><View style={[s.line,{backgroundColor:t.border}]}/><Text style={{color:t.text,fontWeight:'800'}}>Moderator review</Text><Text style={{color:t.textMuted,fontSize:12,marginTop:4}}>{appeal.status==='pending'?'Your appeal is waiting for a moderator.':'A moderator has completed the review.'}</Text><View style={[s.line,{backgroundColor:t.border}]}/><Text style={{color:t.text,fontWeight:'800'}}>Decision</Text><Text style={{color:t.textMuted,fontSize:12,marginTop:4}}>{appeal.status==='pending'?'No decision has been made yet.':appeal.status==='approved'?'Your account restriction has been lifted.':'The restriction remains active.'}</Text></View>
  </>}
  <Pressable onPress={load} style={[s.button,{borderColor:t.border}]}><Text style={{color:t.accent,fontWeight:'900'}}>Refresh status</Text></Pressable>
  <Pressable onPress={()=>router.replace('/account/disabled')} style={s.link}><Text style={{color:t.textMuted,fontWeight:'800'}}>Back to account information</Text></Pressable>
 </ScrollView></SafeAreaView>
}
const s=StyleSheet.create({screen:{flex:1},body:{padding:18,paddingBottom:40},title:{fontSize:27,fontWeight:'900',marginTop:18,marginBottom:16},card:{borderWidth:1,borderRadius:14,padding:16},status:{fontSize:22,fontWeight:'900',marginTop:8},timeline:{padding:16,marginTop:18},line:{width:2,height:24,marginVertical:8,marginLeft:5},button:{minHeight:48,borderWidth:1,borderRadius:12,alignItems:'center',justifyContent:'center',marginTop:18},link:{alignItems:'center',padding:15}});
