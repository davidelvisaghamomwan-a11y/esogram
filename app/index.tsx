import { StatusBar } from 'expo-status-bar';
import { StyleSheet, Text, TouchableOpacity, View, Image, TextInput, Pressable, Modal } from 'react-native';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const LANGUAGES = [
  { label: 'English (US)', short: 'English(US)' },
  { label: 'English (UK)', short: 'English(UK)' },
  { label: 'Español', short: 'Español' },
  { label: 'Français', short: 'Français' },
  { label: 'Deutsch', short: 'Deutsch' },
] as const;

type LanguageKey = (typeof LANGUAGES)[number]['short'];

type LoginStrings = {
  menuTitle: string;
  changeLanguage: string;
  username: string;
  password: string;
  login: string;
  forgot: string;
  create: string;
};

const STRINGS: Record<LanguageKey, LoginStrings> = {
  'English(US)': {
    menuTitle: 'Choose your language',
    changeLanguage: 'Change language',
    username: 'Username, email or mobile number',
    password: 'Password',
    login: 'Log in',
    forgot: 'Forgot Password?',
    create: 'Create new account',
  },
  'English(UK)': {
    menuTitle: 'Choose your language',
    changeLanguage: 'Change language',
    username: 'Username, email or mobile number',
    password: 'Password',
    login: 'Log in',
    forgot: 'Forgot Password?',
    create: 'Create new account',
  },
  'Español': {
    menuTitle: 'Elige tu idioma',
    changeLanguage: 'Cambiar idioma',
    username: 'Usuario, correo o número de móvil',
    password: 'Contraseña',
    login: 'Iniciar sesión',
    forgot: '¿Olvidaste tu contraseña?',
    create: 'Crear cuenta nueva',
  },
  'Français': {
    menuTitle: 'Choisissez votre langue',
    changeLanguage: 'Changer de langue',
    username: "Nom d'utilisateur, e-mail ou mobile",
    password: 'Mot de passe',
    login: 'Se connecter',
    forgot: 'Mot de passe oublié ?',
    create: 'Créer un compte',
  },
  'Deutsch': {
    menuTitle: 'Wähle deine Sprache',
    changeLanguage: 'Sprache ändern',
    username: 'Benutzername, E-Mail oder Handynummer',
    password: 'Passwort',
    login: 'Anmelden',
    forgot: 'Passwort vergessen?',
    create: 'Neues Konto erstellen',
  },
};

const LANGUAGE_STORAGE_KEY = 'esogram.language';

export default function App() {
  const router = useRouter();

  const onCreateAccountPress = () => {
    router.navigate('/createaccount');
  }

  const onForgotPasswordPress = () => {
    router.navigate('/forgot-password');
  }

  const onLoginPress = () => {
    router.navigate('./home')
  }

  const [languageMenuOpen, setLanguageMenuOpen] = useState(false);
  const [language, setLanguage] = useState<(typeof LANGUAGES)[number]>(LANGUAGES[0]);
  const t = STRINGS[language.short];

  useEffect(() => {
    AsyncStorage.getItem(LANGUAGE_STORAGE_KEY)
      .then((saved) => {
        const match = LANGUAGES.find((item) => item.short === saved);
        if (match) setLanguage(match);
      })
      .catch(() => {});
  }, []);

  const selectLanguage = (item: typeof LANGUAGES[number]) => {
    setLanguage(item);
    setLanguageMenuOpen(false);
    AsyncStorage.setItem(LANGUAGE_STORAGE_KEY, item.short).catch(() => {});
  };

  return (
    <View style={styles.container}>
      <View style ={{
        position: 'absolute',
      top: 40,
      left: 0,
      right: 0,
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      }}>
      
      <Text style={{ fontWeight: 'bold', }}>{language.short}</Text>
      <Pressable
        onPress={() => setLanguageMenuOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={t.changeLanguage}
        hitSlop={8}>
        <Image source ={require('@/assets/images/down-arrow.png')}
        style ={{ width : 12, height : 12, marginTop:5}} />
      </Pressable>

     </View>
      
      <Image
       source={require('@/assets/images/instagram.png')} 
       style={{
         width: 65, 
         height: 65, 
         marginBottom: 50 
         }} />
      <View style={{ padding: 10 }}>
      <TextInput placeholder={t.username}
       style={{ 
        backgroundColor: '#ffffff', 
        borderWidth: 1, 
        borderColor: '#3a3838ff', 
        borderRadius: 10,
        paddingHorizontal: 15,
        paddingVertical: 10,
        marginBottom: 15,
        textAlign: 'left'
        }}/>
      <TextInput placeholder={t.password}  
      style={{
        width: 330,
        backgroundColor: '#ffffff', 
        borderWidth: 1, 
        borderColor: '#3a3838ff', 
        borderRadius: 10,
        paddingHorizontal: 15,
        paddingVertical: 10,
        marginBottom: 15,
        textAlign: "left",
        
      }}
      />
      </View>

      <TouchableOpacity
       style={{ 
        backgroundColor: '#1877F2',
        borderRadius:30, 
        paddingHorizontal:150, 
        paddingVertical:10}} 
       onPress={onLoginPress}>

        <Text
         style={{ color: 'white', fontWeight: 'bold'  }}>
          {t.login}
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={{ marginTop: 20 }}
        onPress={onForgotPasswordPress}>
        <Text
         style={{ color: '#000000', fontWeight: 'bold' }}>
          {t.forgot}
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={{
           marginBottom: 20, 
           justifyContent: 'flex-end', 
            position: 'absolute', 
           bottom: 40,
           backgroundColor: '#FFFFFF',
        borderWidth: 1,
           borderColor: '#1877F2',
        borderRadius:30, 
       paddingHorizontal:100,
        paddingVertical:10
          }}
        onPress={onCreateAccountPress}>
        <Text
         style={{ color: '#1877F2', fontWeight: 'bold' }}>
          {t.create}
        </Text>
      </TouchableOpacity>
      <Text style={{ 
        color: '#757070ff', 
        fontWeight: 'bold', 
        bottom: 27, 
        position: 'absolute'
         }}>
          ∞ Meta
      </Text>
      
      <Modal
        visible={languageMenuOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setLanguageMenuOpen(false)}>
        <Pressable style={styles.menuBackdrop} onPress={() => setLanguageMenuOpen(false)}>
          <View style={styles.menuCard}>
            <Text style={styles.menuTitle}>{t.menuTitle}</Text>
            {LANGUAGES.map((item) => {
              const selected = item.short === language.short;
              return (
                <TouchableOpacity
                  key={item.short}
                  style={styles.menuItem}
                  onPress={() => selectLanguage(item)}>
                  <Text style={[styles.menuItemText, selected && styles.menuItemTextSelected]}>
                    {item.label}
                  </Text>
                  {selected && <Text style={styles.menuCheck}>✓</Text>}
                </TouchableOpacity>
              );
            })}
          </View>
        </Pressable>
      </Modal>

      <StatusBar style="auto" />
      
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
   flex:1,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.35)',
    alignItems: 'center',
    paddingTop: 90,
  },
  menuCard: {
    width: 260,
    backgroundColor: '#ffffff',
    borderRadius: 12,
    paddingVertical: 8,
    shadowColor: '#000000',
    shadowOpacity: 0.2,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  menuTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#757070ff',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  menuItemText: {
    fontSize: 15,
  },
  menuItemTextSelected: {
    fontWeight: 'bold',
    color: '#1877F2',
  },
  menuCheck: {
    color: '#1877F2',
    fontWeight: 'bold',
  },
});
