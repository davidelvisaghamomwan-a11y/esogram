import { Text, TouchableOpacity, Pressable, Image, View, TextInput } from 'react-native'
import React, { useState } from 'react'
import { useFonts, Roboto_500Medium, Roboto_300Light, Roboto_600SemiBold, Roboto_400Regular } from '@expo-google-fonts/roboto'
import { router } from 'expo-router'
import { useLanguage } from '@/lib/i18n'
import { LanguageMenu } from '@/components/LanguageMenu'

const Forgotpassword = () => {
    let [fontsLoaded, fontError] = useFonts({
        Roboto_500Medium,
        Roboto_300Light,
        Roboto_600SemiBold,
        Roboto_400Regular
      });

  const [resetSent, setResetSent] = useState(false);
  const [mobileMode, setMobileMode] = useState(false);
  const [notice, setNotice] = useState('');
  const { t } = useLanguage();

      if (!fontsLoaded && !fontError) {
        return null; // or a loading spinner
      }

  return (
    <View style={{ paddingHorizontal: 12, paddingTop: 35, flex: 1, backgroundColor: '#ffffff',  }}>
        <View style={{
        position: 'absolute',
      top: 40,
      flexDirection: 'row',
      justifyContent: 'flex-start',
      alignItems: 'center',
      }}>
      <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}>
                 <Image source={require('@/assets/images/arrow-left.png')}
                 style = {{ width: 24, height: 24, marginLeft: 10, resizeMode: 'contain'}}/>
                </Pressable>
      </View>
      <View style={{ position: 'absolute', top: 38, right: 12 }}>
        <LanguageMenu />
      </View>
      <View style= {{ marginTop: 50,}}>
        <Text
        style={{
          fontSize: 24,
          fontFamily:'Roboto_600SemiBold',
          top: 10
          }}>
        {t.forgotPassword.title}
        </Text>
        <Text
        style={{
          fontFamily:'Roboto_400Regular',
          gap: 20,
          position: 'relative',
          marginTop: 15,
          }}>
          {mobileMode
            ? t.forgotPassword.promptMobile
            : t.forgotPassword.promptEmail}
          </Text>
        <TouchableOpacity
          onPress={() => setNotice(t.forgotPassword.cantResetNotice)}>
          <Text style={{
            fontFamily:'Roboto_500Medium',
            color: '#3879e2ff',
            marginTop: 2,
          }}>
            {t.forgotPassword.cantReset}
          </Text>
        </TouchableOpacity>
        <TextInput
         placeholder={mobileMode ? t.forgotPassword.mobilePlaceholder : t.forgotPassword.emailPlaceholder}
         style={{
          backgroundColor: '#ffffff',
          borderWidth: 1,
          borderRadius: 10,
          color: '#000000',
          padding: 10,
          paddingVertical: 15,
          borderColor: '#c4c4c4ff',
          marginTop: 20,
         }}/>
        <TouchableOpacity
          onPress={() => { setNotice(''); setResetSent(true); }}>
          <Text style={{
            backgroundColor: '#3879e2ff',
            color: '#ffffff',
            textAlign: 'center',
            paddingVertical: 10,
            borderRadius: 35,
            fontFamily: 'Roboto_500Medium',
            marginTop: 20,
          }}>
            {t.forgotPassword.submit}
          </Text>
        </TouchableOpacity>
        {resetSent && (
          <Text style={{
            textAlign: 'center',
            marginTop: 15,
            fontFamily: 'Roboto_400Regular',
            color: '#3879e2ff',
          }}>
            {t.forgotPassword.sent}
          </Text>
        )}
        <TouchableOpacity
          onPress={() => { setMobileMode(true); setNotice(''); }}>
          <Text style={{
            fontFamily:'Roboto_500Medium',
            textAlign: 'center',
            marginTop: 12,
          }}>
            {t.forgotPassword.findByMobile}
          </Text>
        </TouchableOpacity>
      <Text style={{
        textAlign: 'center',
        marginVertical: 20,
        fontFamily: 'Roboto_400Regular',
        color: '#808080',
      }}>
        ────────────── {t.forgotPassword.or} ───────────────

      </Text>
      <TouchableOpacity
        onPress={() => setNotice(t.forgotPassword.facebookNotice)}
        style={{
          backgroundColor: '#ffffff',
          alignItems: 'center',
          borderColor: '#c4c4c4ff',
          borderWidth: 1,
          paddingVertical: 7,
          borderRadius: 35,
          fontFamily: 'Roboto_700Bold',

        }}>
        <Text style={{
          fontFamily: 'Roboto_500Medium',
        }}>
          {t.forgotPassword.facebook}
        </Text>
      </TouchableOpacity>
        {notice !== '' && (
          <Text style={{
            textAlign: 'center',
            marginTop: 12,
            fontFamily: 'Roboto_400Regular',
            color: '#3879e2ff',
          }}>
            {notice}
          </Text>
        )}
     </View>
    </View>
  )
}

export default Forgotpassword
