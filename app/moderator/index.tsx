import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { apiRequest } from '@/lib/api';
import { useTheme } from '@/lib/theme';

const links = [
  { title: 'Characters', subtitle: 'View characters; the administrator manages profiles and posts', icon: '◉', route: '/studio/characters' },
  { title: 'AI content moderation', subtitle: 'Review sensitive photos and videos flagged by AI', icon: '✦', route: '/moderator/ai' },
  { title: 'Reports inbox', subtitle: 'Review reports and evidence', icon: '⚑', route: '/moderator/reports', key: 'open' },
  { title: 'Support inbox', subtitle: 'Reply to Contact Us messages and resolve requests', icon: '✉', route: '/moderator/support' },
  { title: 'Support inbox', subtitle: 'Read user messages, reply and resolve support requests', icon: '✉', route: '/moderator/support' },
  { title: 'User investigations', subtitle: 'Account profiles and report history', icon: '◉', route: '/moderator/users' },
  { title: 'Verified requests', subtitle: 'Approve or reject public verification applications', icon: '✓', route: '/moderator/verified' },
  { title: 'Account appeals', subtitle: 'Review disabled-account appeals and restore access', icon: '⚖', route: '/moderator/account-appeals' },
  { title: 'Moderation audit log', subtitle: 'Review every moderator decision', icon: '▤', route: '/moderator/activity' },
  { title: 'Login & security activity', subtitle: 'Available security telemetry', icon: '⌁', route: '/moderator/login-activity' },
];
export default function ModeratorHome() {
 const theme=useTheme(), router=useRouter();
 const [data,setData]=useState<any>(null),[loading,setLoading]=useState(true),[error,setError]=useState('');
 useFocusEffect(useCallback(()=>{let active=true;setLoading(true);apiRequest<any>('/api/moderation/overview').then(v=>{if(active){setData(v);setError('');}}).catch(e=>{if(active)setError(e.message||'Access denied');}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[]));
 const Stat=({label,value,color}:any)=><View style={[s.stat,{backgroundColor:theme.surface,borderColor:theme.border}]}><Text style={[s.value,{color:color||theme.text}]}>{value??'—'}</Text><Text style={[s.label,{color:theme.textMuted}]}>{label}</Text></View>;
 return <SafeAreaView style={[s.screen,{backgroundColor:theme.background}]}><ScrollView contentContainerStyle={s.content}>
 <Text style={[s.eyebrow,{color:theme.accent}]}>ESOGRAM TRUST & SAFETY</Text><Text style={[s.title,{color:theme.text}]}>Moderator Center</Text><Text style={[s.sub,{color:theme.textMuted}]}>Review reports, investigate accounts and record enforcement decisions.</Text>
 {loading?<ActivityIndicator color={theme.accent} style={{margin:24}}/>:error?<Text style={{color:theme.danger,marginVertical:18}}>{error}</Text>:<>
 <View style={s.stats}><Stat label="Open reports" value={data?.counts?.open}/><Stat label="In review" value={data?.counts?.reviewing}/></View><View style={s.stats}><Stat label="Urgent" value={data?.counts?.urgent} color={theme.danger}/><Stat label="Resolved" value={data?.counts?.resolved}/></View><View style={s.stats}><Stat label="AI review" value={data?.counts?.ai_pending}/><Stat label="AI blocked" value={data?.counts?.ai_blocked} color={theme.danger}/></View>
 <Text style={[s.section,{color:theme.text}]}>Moderation tools</Text>
 {links.map(item=><Pressable key={item.route} onPress={()=>router.push(item.route as any)} style={[s.link,{backgroundColor:theme.surface,borderColor:theme.border}]}><Text style={s.icon}>{item.icon}</Text><View style={{flex:1}}><Text style={[s.linkTitle,{color:theme.text}]}>{item.title}</Text><Text style={[s.linkSub,{color:theme.textMuted}]}>{item.subtitle}</Text></View><Text style={{color:theme.textMuted,fontSize:22}}>›</Text></Pressable>)}
 {data?.is_admin && <Pressable onPress={()=>router.push('/moderator/ads' as any)} style={[s.link,{backgroundColor:theme.surface,borderColor:theme.border}]}><Text style={s.icon}>▣</Text><View style={{flex:1}}><Text style={[s.linkTitle,{color:theme.text}]}>Esogram Ads Manager</Text><Text style={[s.linkSub,{color:theme.textMuted}]}>Create and manage sponsored Reels and feed campaigns</Text></View><Text style={{color:theme.textMuted,fontSize:22}}>›</Text></Pressable>}
 {data?.is_admin && <Pressable onPress={()=>router.push('/moderator/team' as any)} style={[s.link,{backgroundColor:theme.surface,borderColor:theme.border}]}><Text style={s.icon}>✚</Text><View style={{flex:1}}><Text style={[s.linkTitle,{color:theme.text}]}>Manage moderators</Text><Text style={[s.linkSub,{color:theme.textMuted}]}>Add or remove moderators by email</Text></View><Text style={{color:theme.textMuted,fontSize:22}}>›</Text></Pressable>}
 <Text style={[s.section,{color:theme.text}]}>Recent reports</Text>
 {(data?.recent_reports??[]).map((r:any)=><Pressable key={r.id} onPress={()=>router.push('/moderator/reports' as any)} style={[s.report,{borderBottomColor:theme.border}]}><View style={{flex:1}}><Text style={[s.linkTitle,{color:theme.text}]}>{r.reason} · {r.content_type}</Text><Text style={[s.linkSub,{color:theme.textMuted}]}>@{r.target_username||'Unknown user'} · {r.status}</Text></View><Text style={{color:r.priority==='high'?theme.danger:theme.textMuted}}>{r.priority==='high'?'HIGH':'›'}</Text></Pressable>)}
 </>}
 <Text style={[s.foot,{color:theme.textMuted}]}>Access is restricted by the Worker. Sensitive access and moderation decisions must be audited.</Text>
 </ScrollView></SafeAreaView>;
}
const s=StyleSheet.create({screen:{flex:1},content:{padding:18,paddingBottom:40},eyebrow:{fontSize:10,fontWeight:'800',letterSpacing:1.6},title:{fontSize:28,fontWeight:'900',marginTop:8},sub:{fontSize:13,lineHeight:19,marginTop:6,marginBottom:20},stats:{flexDirection:'row',gap:10,marginBottom:10},stat:{flex:1,borderWidth:1,borderRadius:14,padding:15},value:{fontSize:25,fontWeight:'900'},label:{fontSize:12,marginTop:4},section:{fontSize:17,fontWeight:'800',marginTop:25,marginBottom:12},link:{flexDirection:'row',alignItems:'center',gap:12,padding:15,borderRadius:13,borderWidth:1,marginBottom:9,minHeight:70},icon:{fontSize:23,width:30,textAlign:'center'},linkTitle:{fontSize:14,fontWeight:'800'},linkSub:{fontSize:12,marginTop:4},report:{flexDirection:'row',alignItems:'center',paddingVertical:13,borderBottomWidth:StyleSheet.hairlineWidth},foot:{fontSize:11,lineHeight:16,marginTop:24}});
