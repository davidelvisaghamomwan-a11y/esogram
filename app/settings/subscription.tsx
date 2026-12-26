import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { useTheme } from '@/lib/theme';
import { VerifiedProfileCard } from '@/components/verified/VerifiedProfileCard';
import { useProfileStore } from '@/store/profileStore';
import { useVerifiedStore } from '@/store/verifiedStore';
import { fetchBillingSubscription, openBillingPortal, startPremiumCheckout, type BillingSubscription } from '@/lib/billingApi';

function prettyDate(value?: string | null) {
  if (!value) return 'Not available';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Not available' : date.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
}

export default function SubscriptionScreen() {
  const theme = useTheme();
  const router = useRouter();
  const me = useProfileStore((state) => state.me);
  const verified = useVerifiedStore((state) => state.isVerified);
  const refreshStatus = useVerifiedStore((state) => state.refreshStatus);
  const [subscription, setSubscription] = useState<BillingSubscription | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    setLoading(true);
    try { setSubscription((await fetchBillingSubscription()).subscription); setError(''); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not load subscription details.'); }
    finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => {
    // The Worker decides if this account has a blue tick. Refresh it with the
    // billing status so a stale device cache cannot show "You're Verified".
    void refreshStatus().catch(() => {});
    void refresh();
  }, [refresh, refreshStatus]));
  const checkout = async (plan: 'monthly' | 'yearly') => {
    setBusy(true);
    try { const result = await startPremiumCheckout(plan); await Linking.openURL(result.checkout_url); }
    catch (e) { Alert.alert('Checkout unavailable', e instanceof Error ? e.message : 'Could not open Stripe Checkout.'); }
    finally { setBusy(false); }
  };
  const portal = async () => {
    setBusy(true);
    try { const result = await openBillingPortal(); await Linking.openURL(result.portal_url); }
    catch (e) { Alert.alert('Billing settings unavailable', e instanceof Error ? e.message : 'Could not open Stripe Billing Portal.'); }
    finally { setBusy(false); }
  };
  const active = Boolean(subscription && ['active', 'trialing'].includes(subscription.status));
  return <SafeAreaView style={[s.root,{backgroundColor:theme.background}]}>
    <ScrollView contentContainerStyle={s.body}>
      <Pressable onPress={()=>router.back()}><Text style={{color:theme.accent,fontWeight:'800'}}>‹ Back to Settings</Text></Pressable>
      <Text style={[s.title,{color:theme.text}]}>Esogram Premium</Text>
      <Text style={[s.subtitle,{color:theme.textMuted}]}>Manage your recurring membership securely through Stripe.</Text>
      <VerifiedProfileCard username={me} verified={verified} style={s.verifiedBanner} />
      {loading ? <ActivityIndicator color={theme.accent} style={{margin:24}}/> :
        <View style={[s.panel,{backgroundColor:theme.surface,borderColor:theme.border}]}>
          <Text style={[s.section,{color:theme.text}]}>Current subscription</Text>
          <Text style={[s.status,{color:active?theme.accent:theme.textMuted}]}>{subscription?.status?.replace(/_/g,' ').toUpperCase()??'NO ACTIVE SUBSCRIPTION'}</Text>
          {subscription ? <>
            {subscription.staff ? <Text style={[s.detail,{color:theme.textMuted}]}>Staff membership is active automatically.</Text> : <>
              <Text style={[s.detail,{color:theme.textMuted}]}>Plan: {subscription.plan}</Text>
              <Text style={[s.detail,{color:theme.textMuted}]}>Current period ends: {prettyDate(subscription.current_period_end)}</Text>
            </>}
            {subscription.cancel_at_period_end ? <Text style={[s.detail,{color:theme.danger}]}>Cancellation is scheduled for the end of this period.</Text>:null}
            {subscription.risk_status==='review' ? <Text style={[s.detail,{color:theme.danger}]}>A payment risk event needs billing review.</Text>:null}
          </>:<Text style={[s.detail,{color:theme.textMuted}]}>You have not subscribed yet.</Text>}
          {error?<Text style={{color:theme.danger}}>{error}</Text>:null}
          <Pressable onPress={refresh} style={[s.secondary,{borderColor:theme.border}]}><Text style={{color:theme.text,fontWeight:'800'}}>Refresh status</Text></Pressable>
          {subscription?.has_billing_customer ? <Pressable disabled={busy} onPress={()=>void portal()} style={[s.primary,{backgroundColor:theme.accent,opacity:busy?0.6:1}]}><Text style={{color:theme.onAccent,fontWeight:'900'}}>Manage billing in Stripe</Text></Pressable>:null}
        </View>}
      {(!subscription || ['canceled','incomplete','incomplete_expired'].includes(subscription.status)) ? <View style={[s.panel,{backgroundColor:theme.surface,borderColor:theme.border}]}>
        <Text style={[s.section,{color:theme.text}]}>Choose a billing period</Text>
        <Text style={[s.detail,{color:theme.textMuted}]}>Stripe Checkout displays the configured price and applicable tax before payment.</Text>
        <Pressable disabled={busy} onPress={()=>void checkout('monthly')} style={[s.primary,{backgroundColor:theme.accent,opacity:busy?0.6:1}]}>
          {busy?<ActivityIndicator color={theme.onAccent}/>:<Text style={{color:theme.onAccent,fontWeight:'900'}}>Continue with monthly</Text>}
        </Pressable>
        <Pressable disabled={busy} onPress={()=>void checkout('yearly')} style={[s.secondary,{borderColor:theme.border,opacity:busy?0.6:1}]}><Text style={{color:theme.text,fontWeight:'900'}}>Continue with yearly</Text></Pressable>
      </View>:null}
      <Text style={[s.footnote,{color:theme.textMuted}]}>Subscription access changes only after a verified Stripe webhook. Renewals, cancellations, failed payments and payment-risk events are reconciled on the server. Tax may apply based on your location and Stripe Tax registration.</Text>
    </ScrollView>
  </SafeAreaView>;
}
const s=StyleSheet.create({root:{flex:1},body:{padding:18,paddingBottom:48,gap:14},title:{fontSize:28,fontWeight:'900',marginTop:12},subtitle:{fontSize:13,lineHeight:19,marginTop:-8},verifiedBanner:{marginHorizontal:0,marginTop:0,marginBottom:0},panel:{borderWidth:1,borderRadius:16,padding:16,gap:10},section:{fontSize:17,fontWeight:'900'},status:{fontSize:14,fontWeight:'900'},detail:{fontSize:13,lineHeight:19},primary:{minHeight:48,borderRadius:11,alignItems:'center',justifyContent:'center',paddingHorizontal:14,marginTop:4},secondary:{minHeight:46,borderWidth:1,borderRadius:11,alignItems:'center',justifyContent:'center',paddingHorizontal:14,marginTop:4},footnote:{fontSize:11,lineHeight:17,marginTop:6}});
