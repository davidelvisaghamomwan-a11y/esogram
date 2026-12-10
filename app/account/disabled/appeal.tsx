import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { submitAccountAppeal } from '@/lib/api';
import { useTheme } from '@/lib/theme';

type Picked = { uri: string; name: string; type: string };
export default function AccountAppealScreen() {
  const theme=useTheme(),router=useRouter();
  const [reason,setReason]=useState(''),[front,setFront]=useState<Picked|null>(null),[back,setBack]=useState<Picked|null>(null),[evidence,setEvidence]=useState<Picked|null>(null);
  const [agreed,setAgreed]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const pick=async(setter:(v:Picked|null)=>void)=>{
    const result=await ImagePicker.launchImageLibraryAsync({mediaTypes:['images'],allowsEditing:false,quality:0.85});
    if(result.canceled||!result.assets?.[0])return;
    const asset=result.assets[0];
    setter({uri:asset.uri,name:asset.fileName||('attachment-'+Date.now()+'.jpg'),type:asset.mimeType||'image/jpeg'});
  };
  const submit=async()=>{
    setError('');
    if(reason.trim().length<50){setError('Please explain what happened in at least 50 characters.');return;}
    if(!front||!back){setError('Upload the front and back of your identification.');return;}
    if(!agreed){setError('Confirm that the information is accurate before submitting.');return;}
    setBusy(true);
    try{await submitAccountAppeal({reason,front,back,evidence});router.replace('/account/disabled/status');}
    catch(e:any){setError(e?.message||'Your appeal could not be submitted. Try again.');}
    finally{setBusy(false);}
  };
  const upload=(label:string,value:Picked|null,setter:(v:Picked|null)=>void,required=false)=><View style={[s.upload,{borderColor:theme.border,backgroundColor:theme.surface}]}><View style={{flex:1}}><Text style={{color:theme.text,fontWeight:'800'}}>{label}{required?' *':''}</Text><Text style={{color:theme.textMuted,fontSize:11,marginTop:4}}>{value?.name||'JPG or PNG image · maximum 8 MB'}</Text></View><Pressable onPress={()=>pick(setter)}><Text style={{color:theme.accent,fontWeight:'900'}}>Choose</Text></Pressable></View>;
  return <SafeAreaView style={[s.screen,{backgroundColor:theme.background}]}><ScrollView contentContainerStyle={s.body}>
    <Pressable onPress={()=>router.back()}><Text style={{color:theme.accent,fontWeight:'800'}}>‹ Back</Text></Pressable>
    <Text style={[s.title,{color:theme.text}]}>Appeal your account disablement</Text>
    <Text style={[s.copy,{color:theme.textMuted}]}>Tell us why you believe this decision should be reviewed. Upload clear identification so the moderation team can verify your request.</Text>
    <Text style={[s.label,{color:theme.text}]}>Your explanation</Text>
    <TextInput multiline value={reason} onChangeText={setReason} maxLength={5000} placeholder="Explain what happened and why you believe the restriction should be reconsidered…" placeholderTextColor={theme.textMuted} style={[s.input,{color:theme.text,borderColor:theme.border,backgroundColor:theme.surface}]} />
    <Text style={[s.counter,{color:reason.length>=50?theme.textMuted:theme.danger}]}>{reason.length}/5000 · at least 50 characters</Text>
    <Text style={[s.label,{color:theme.text,marginTop:20}]}>Identity documents</Text>
    {upload('ID front side',front,setFront,true)}
    {upload('ID back side',back,setBack,true)}
    <Text style={[s.label,{color:theme.text,marginTop:20}]}>Supporting evidence (optional)</Text>
    {upload('Screenshot or supporting image',evidence,setEvidence)}
    <View style={s.agree}><Switch value={agreed} onValueChange={setAgreed} trackColor={{true:theme.accent}}/><Text style={[s.copy,{color:theme.text,flex:1,marginTop:0}]}>I confirm that the information and documents I submitted are accurate and belong to me.</Text></View>
    {!!error&&<Text style={{color:theme.danger,marginTop:12}}>{error}</Text>}
    <Pressable disabled={busy} onPress={submit} style={[s.button,{backgroundColor:theme.accent,opacity:busy?0.65:1}]}>{busy?<ActivityIndicator color="#fff"/>:<Text style={s.buttonText}>Submit appeal</Text>}</Pressable>
    <Text style={[s.foot,{color:theme.textMuted}]}>Your documents are uploaded to private storage and are available only to authorized Esogram moderators.</Text>
  </ScrollView></SafeAreaView>;
}
const s=StyleSheet.create({screen:{flex:1},body:{padding:18,paddingBottom:42},title:{fontSize:27,fontWeight:'900',marginTop:18},copy:{fontSize:13,lineHeight:20,marginTop:8},label:{fontSize:14,fontWeight:'900',marginTop:22,marginBottom:8},input:{minHeight:150,borderWidth:1,borderRadius:12,padding:13,textAlignVertical:'top',fontSize:14},counter:{fontSize:11,textAlign:'right',marginTop:6},upload:{minHeight:64,borderWidth:1,borderRadius:12,padding:13,flexDirection:'row',alignItems:'center',gap:12,marginBottom:8},agree:{flexDirection:'row',alignItems:'center',gap:10,marginTop:22},button:{minHeight:50,borderRadius:12,alignItems:'center',justifyContent:'center',marginTop:20},buttonText:{color:'#fff',fontWeight:'900'},foot:{fontSize:11,lineHeight:16,marginTop:14}});
