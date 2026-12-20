import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { goBack } from '@/utils/navigation';
import { createPostBoost } from '@/lib/api';

const BLUE='#0095F6', GREY='#737373';
const GOALS=[{id:'PROFILE_VISITS' as const,label:'More profile visits'},{id:'MESSAGES' as const,label:'More messages'},{id:'WEBSITE_CLICKS' as const,label:'More website visits'}];
const BUDGETS=[{label:'€2 / day',cents:200},{label:'€5 / day',cents:500},{label:'€10 / day',cents:1000}];
export default function PromoteStoryScreen(){
 const insets=useSafeAreaInsets(),params=useLocalSearchParams<{postId?:string}>();
 const postId=typeof params.postId==='string'?params.postId:'';
 const [goal,setGoal]=useState<(typeof GOALS)[number]['id']>('PROFILE_VISITS');
 const [budget,setBudget]=useState(BUDGETS[1]),[days,setDays]=useState(7),[loading,setLoading]=useState(false);
 const [result,setResult]=useState<{id:string;status:string}|null>(null),[error,setError]=useState('');
 const submit=async()=>{if(!postId){setError('Open Boost from one of your published posts to select the content.');return;}
 setLoading(true);setError('');try{const r=await createPostBoost({postId,goal,dailyBudgetCents:budget.cents,days});setResult(r.boost);if(r.checkout_url) await Linking.openURL(r.checkout_url);}catch(e){setError(e instanceof Error?e.message:'Could not submit boost.');}finally{setLoading(false);}};
 return <View style={[s.screen,{paddingTop:insets.top}]}>
 <View style={s.header}><Pressable onPress={()=>goBack('/story/settings')}><Ionicons name="chevron-back" size={26}/></Pressable><Text style={s.title}>Boost post</Text><View style={{width:26}}/></View>
 <ScrollView contentContainerStyle={[s.content,{paddingBottom:insets.bottom+30}]}>
 <View style={s.card}><Ionicons name="megaphone-outline" size={22} color={BLUE}/><Text style={s.cardTitle}>Reach more people</Text><Text style={s.muted}>Choose a goal, daily budget and duration. Promotions are reviewed before delivery. The campaign budget is prepaid securely in euros.</Text></View>
 <Text style={s.label}>Goal</Text>{GOALS.map(x=><Pressable key={x.id} onPress={()=>setGoal(x.id)} style={[s.option,goal===x.id&&s.selected]}><Text>{x.label}</Text>{goal===x.id?<Ionicons name="checkmark-circle" color={BLUE}/>:null}</Pressable>)}
 <Text style={s.label}>Daily budget</Text>{BUDGETS.map(x=><Pressable key={x.cents} onPress={()=>setBudget(x)} style={[s.option,budget.cents===x.cents&&s.selected]}><Text>{x.label}</Text>{budget.cents===x.cents?<Ionicons name="checkmark-circle" color={BLUE}/>:null}</Pressable>)}
 <Text style={s.label}>Duration</Text><View style={s.days}>{[3,7,14,30].map(x=><Pressable key={x} onPress={()=>setDays(x)} style={[s.day,days===x&&s.selected]}><Text>{x} days</Text></Pressable>)}</View>
 <View style={s.total}><Text style={s.muted}>Campaign budget</Text><Text style={s.amount}>€{(budget.cents*days/100).toFixed(2)}</Text></View>
 <Pressable onPress={submit} disabled={loading||!!result} style={s.cta}>{loading?<ActivityIndicator color="#fff"/>:<Text style={s.ctaText}>{result?'Submitted — checkout opened':'Continue to payment'}</Text>}</Pressable>
 {error?<Text accessibilityRole="alert" style={s.error}>{error}</Text>:null}
 {result?<Text style={s.muted}>Boost {result.id} submitted ({result.status}). Complete Stripe checkout; the campaign remains under review until a moderator approves it.</Text>:null}
 </ScrollView></View>;
}
const s=StyleSheet.create({screen:{flex:1,backgroundColor:'#fff'},header:{height:52,paddingHorizontal:14,flexDirection:'row',alignItems:'center',justifyContent:'space-between'},title:{fontSize:16,fontWeight:'700'},content:{padding:14,gap:10},card:{borderWidth:1,borderColor:'#DBDBDB',borderRadius:12,padding:14,gap:7},cardTitle:{fontSize:16,fontWeight:'700'},muted:{fontSize:12,color:GREY,lineHeight:18},label:{fontSize:12,fontWeight:'700',color:GREY,marginTop:8},option:{borderWidth:1,borderColor:'#DBDBDB',borderRadius:10,padding:13,flexDirection:'row',justifyContent:'space-between',alignItems:'center'},selected:{borderColor:BLUE,backgroundColor:'#E7F3FF'},days:{flexDirection:'row',gap:7},day:{flex:1,borderWidth:1,borderColor:'#DBDBDB',borderRadius:9,padding:12,alignItems:'center'},total:{paddingVertical:12,borderTopWidth:1,borderColor:'#DBDBDB',flexDirection:'row',justifyContent:'space-between',alignItems:'center'},amount:{fontSize:20,fontWeight:'800'},cta:{backgroundColor:BLUE,borderRadius:10,padding:14,alignItems:'center'},ctaText:{color:'#fff',fontWeight:'700'},error:{color:'#D93025',fontSize:12}});
