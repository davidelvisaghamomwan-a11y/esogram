import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { getLocales } from 'expo-localization';

export const LANGUAGES = [
  { label: 'English (US)', short: 'English(US)', code: 'en' },
  { label: 'Español', short: 'Español', code: 'es' },
  { label: 'Français', short: 'Français', code: 'fr' },
  { label: 'Deutsch', short: 'Deutsch', code: 'de' },
] as const;

export type Language = (typeof LANGUAGES)[number];
export type LanguageKey = Language['short'];

export type Strings = {
  login: {
    menuTitle: string;
    changeLanguage: string;
    username: string;
    password: string;
    submit: string;
    forgot: string;
    create: string;
  };
  createAccount: {
    title: string;
    helper: string;
    mobilePlaceholder: string;
    notice: string;
    next: string;
    signUpWithEmail: string;
  };
  forgotPassword: {
    title: string;
    promptEmail: string;
    promptMobile: string;
    cantReset: string;
    cantResetNotice: string;
    emailPlaceholder: string;
    mobilePlaceholder: string;
    submit: string;
    sent: string;
    findByMobile: string;
    or: string;
    facebook: string;
    facebookNotice: string;
  };
  home: {
    yourStory: string;
    suggested: string;
    follow: string;
    likes: string;
    viewAll: string;
    comments: string;
    today: string;
    daysAgo: string;
    noPosts: string;
  };
  profile: {
    posts: string;
    followers: string;
    following: string;
    edit: string;
    follow: string;
    message: string;
    saved: string;
  };
  comments: {
    title: string;
    placeholder: string;
    post: string;
    empty: string;
  };
};

export const STRINGS: Record<LanguageKey, Strings> = {
  'English(US)': {
    login: {
      menuTitle: 'Choose your language',
      changeLanguage: 'Change language',
      username: 'Username, email or mobile number',
      password: 'Password',
      submit: 'Log in',
      forgot: 'Forgot Password?',
      create: 'Create new account',
    },
    createAccount: {
      title: "What's your mobile number?",
      helper: 'Enter the mobile number where you can be contacted. No one will see this on your profile',
      mobilePlaceholder: 'Mobile number',
      notice: 'You may recieve WhatsApp and SMS notifications from us for security and login purposes.',
      next: 'Next',
      signUpWithEmail: 'Sign up with email',
    },
    forgotPassword: {
      title: 'Find your account',
      promptEmail: 'Enter your email address or',
      promptMobile: 'Enter the mobile number linked to your account.',
      cantReset: "Can't reset your password?",
      cantResetNotice: "If you can't reset your password here, use the mobile number option below or contact support.",
      emailPlaceholder: 'Email address or username',
      mobilePlaceholder: 'Mobile number',
      submit: 'Continue',
      sent: 'If an account matches, we sent password reset instructions.',
      findByMobile: 'Find by mobile number',
      or: 'OR',
      facebook: 'ⓕ︎ Log in with Facebook',
      facebookNotice: 'Facebook login is not connected yet.',
    },
    home: {
      yourStory: 'Your story',
      suggested: 'Suggested for you',
      follow: 'Follow',
      likes: 'likes',
      viewAll: 'View all',
      comments: 'comments',
      today: 'Today',
      daysAgo: 'days ago',
      noPosts: 'No posts yet. Pull down to refresh.',
    },
    profile: {
      posts: 'Posts',
      followers: 'followers',
      following: 'following',
      edit: 'Edit profile',
      follow: 'Follow',
      message: 'Message',
      saved: 'Saved',
    },
    comments: {
      title: 'Comments',
      placeholder: 'Add a comment…',
      post: 'Post',
      empty: 'No comments yet.',
    },
  },
  'Español': {
    login: {
      menuTitle: 'Elige tu idioma',
      changeLanguage: 'Cambiar idioma',
      username: 'Usuario, correo o número de móvil',
      password: 'Contraseña',
      submit: 'Iniciar sesión',
      forgot: '¿Olvidaste tu contraseña?',
      create: 'Crear cuenta nueva',
    },
    createAccount: {
      title: '¿Cuál es tu número de móvil?',
      helper: 'Introduce el número de móvil donde puedan contactarte. Nadie lo verá en tu perfil',
      mobilePlaceholder: 'Número de móvil',
      notice: 'Puede que recibas notificaciones de WhatsApp y SMS por seguridad e inicio de sesión.',
      next: 'Siguiente',
      signUpWithEmail: 'Registrarte con tu correo',
    },
    forgotPassword: {
      title: 'Encuentra tu cuenta',
      promptEmail: 'Introduce tu correo electrónico o',
      promptMobile: 'Introduce el número de móvil vinculado a tu cuenta.',
      cantReset: '¿No puedes restablecer tu contraseña?',
      cantResetNotice: 'Si no puedes restablecer tu contraseña aquí, usa la opción de número de móvil o contacta con soporte.',
      emailPlaceholder: 'Correo electrónico o usuario',
      mobilePlaceholder: 'Número de móvil',
      submit: 'Continuar',
      sent: 'Si existe una cuenta, enviamos instrucciones para restablecer la contraseña.',
      findByMobile: 'Buscar por número de móvil',
      or: 'O',
      facebook: 'ⓕ︎ Iniciar sesión con Facebook',
      facebookNotice: 'El inicio de sesión con Facebook aún no está conectado.',
    },
    home: {
      yourStory: 'Tu historia',
      suggested: 'Sugerencias para ti',
      follow: 'Seguir',
      likes: 'Me gusta',
      viewAll: 'Ver los',
      comments: 'comentarios',
      today: 'Hoy',
      daysAgo: 'días',
      noPosts: 'Aún no hay publicaciones. Desliza para actualizar.',
    },
    profile: {
      posts: 'Publicaciones',
      followers: 'seguidores',
      following: 'siguiendo',
      edit: 'Editar perfil',
      follow: 'Seguir',
      message: 'Mensaje',
      saved: 'Guardado',
    },
    comments: {
      title: 'Comentarios',
      placeholder: 'Añade un comentario…',
      post: 'Publicar',
      empty: 'Aún no hay comentarios.',
    },
  },
  'Français': {
    login: {
      menuTitle: 'Choisissez votre langue',
      changeLanguage: 'Changer de langue',
      username: "Nom d'utilisateur, e-mail ou mobile",
      password: 'Mot de passe',
      submit: 'Se connecter',
      forgot: 'Mot de passe oublié ?',
      create: 'Créer un compte',
    },
    createAccount: {
      title: 'Quel est ton numéro de mobile ?',
      helper: "Indique le numéro de mobile où l'on peut te joindre. Personne ne le verra sur ton profil",
      mobilePlaceholder: 'Numéro de mobile',
      notice: 'Tu peux recevoir des notifications WhatsApp et SMS de notre part pour la sécurité et la connexion.',
      next: 'Suivant',
      signUpWithEmail: "S'inscrire avec un e-mail",
    },
    forgotPassword: {
      title: 'Trouve ton compte',
      promptEmail: 'Indique ton adresse e-mail ou',
      promptMobile: 'Indique le numéro de mobile associé à ton compte.',
      cantReset: 'Impossible de réinitialiser ton mot de passe ?',
      cantResetNotice: "Si tu ne peux pas réinitialiser ton mot de passe ici, utilise l'option du numéro de mobile ou contacte le support.",
      emailPlaceholder: "E-mail ou nom d'utilisateur",
      mobilePlaceholder: 'Numéro de mobile',
      submit: 'Continuer',
      sent: 'Si un compte correspond, nous avons envoyé les instructions de réinitialisation.',
      findByMobile: 'Rechercher par numéro de mobile',
      or: 'OU',
      facebook: 'ⓕ︎ Se connecter avec Facebook',
      facebookNotice: "La connexion avec Facebook n'est pas encore disponible.",
    },
    home: {
      yourStory: 'Ta story',
      suggested: 'Suggéré pour toi',
      follow: 'Suivre',
      likes: "J'aime",
      viewAll: 'Voir les',
      comments: 'commentaires',
      today: "Aujourd'hui",
      daysAgo: 'jours',
      noPosts: 'Aucune publication. Tire vers le bas pour actualiser.',
    },
    profile: {
      posts: 'Publications',
      followers: 'abonnés',
      following: 'abonnements',
      edit: 'Modifier le profil',
      follow: 'Suivre',
      message: 'Message',
      saved: 'Enregistré',
    },
    comments: {
      title: 'Commentaires',
      placeholder: 'Ajouter un commentaire…',
      post: 'Publier',
      empty: 'Aucun commentaire pour le moment.',
    },
  },
  'Deutsch': {
    login: {
      menuTitle: 'Wähle deine Sprache',
      changeLanguage: 'Sprache ändern',
      username: 'Benutzername, E-Mail oder Handynummer',
      password: 'Passwort',
      submit: 'Anmelden',
      forgot: 'Passwort vergessen?',
      create: 'Neues Konto erstellen',
    },
    createAccount: {
      title: 'Wie lautet deine Handynummer?',
      helper: 'Gib die Handynummer an, unter der du erreichbar bist. Sie ist für niemanden in deinem Profil sichtbar',
      mobilePlaceholder: 'Handynummer',
      notice: 'Du erhältst möglicherweise WhatsApp- und SMS-Benachrichtigungen zu Sicherheit und Anmeldung.',
      next: 'Weiter',
      signUpWithEmail: 'Mit E-Mail registrieren',
    },
    forgotPassword: {
      title: 'Konto finden',
      promptEmail: 'Gib deine E-Mail-Adresse ein oder',
      promptMobile: 'Gib die mit deinem Konto verknüpfte Handynummer ein.',
      cantReset: 'Passwort lässt sich nicht zurücksetzen?',
      cantResetNotice: 'Wenn du dein Passwort hier nicht zurücksetzen kannst, nutze die Option mit der Handynummer oder kontaktiere den Support.',
      emailPlaceholder: 'E-Mail-Adresse oder Benutzername',
      mobilePlaceholder: 'Handynummer',
      submit: 'Weiter',
      sent: 'Wenn ein Konto passt, haben wir Anweisungen zum Zurücksetzen gesendet.',
      findByMobile: 'Nach Handynummer suchen',
      or: 'ODER',
      facebook: 'ⓕ︎ Mit Facebook anmelden',
      facebookNotice: 'Facebook-Anmeldung ist noch nicht verbunden.',
    },
    home: {
      yourStory: 'Deine Story',
      suggested: 'Für dich vorgeschlagen',
      follow: 'Folgen',
      likes: 'Gefällt mir',
      viewAll: 'Alle',
      comments: 'Kommentare',
      today: 'Heute',
      daysAgo: 'Tage her',
      noPosts: 'Noch keine Beiträge. Zum Aktualisieren nach unten ziehen.',
    },
    profile: {
      posts: 'Beiträge',
      followers: 'Follower',
      following: 'Gefolgt',
      edit: 'Profil bearbeiten',
      follow: 'Folgen',
      message: 'Nachricht',
      saved: 'Gespeichert',
    },
    comments: {
      title: 'Kommentare',
      placeholder: 'Kommentar hinzufügen…',
      post: 'Posten',
      empty: 'Noch keine Kommentare.',
    },
  },
};

const LANGUAGE_STORAGE_KEY = 'esogram.language';

// Maps a system locale (e.g. "es-MX", "fr_CA") onto one of the supported languages.
export function detectLanguage(locale: string | null | undefined): Language {
  const code = (locale || '').split(/[-_]/)[0].toLowerCase();
  return LANGUAGES.find((item) => item.code === code) ?? LANGUAGES[0];
}

function getDeviceLocale(): string | null {
  if (Platform.OS === 'web') {
    return typeof navigator !== 'undefined' ? navigator.language || null : null;
  }
  return getLocales()[0]?.languageTag ?? null;
}

type LanguageContextValue = {
  language: Language;
  setLanguage: (language: Language) => void;
  t: Strings;
};

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>(() => detectLanguage(getDeviceLocale()));

  useEffect(() => {
    AsyncStorage.getItem(LANGUAGE_STORAGE_KEY)
      .then((saved) => {
        const match = LANGUAGES.find((item) => item.short === saved);
        if (match) setLanguageState(match);
      })
      .catch(() => {});
  }, []);

  const value = useMemo<LanguageContextValue>(
    () => ({
      language,
      setLanguage: (next: Language) => {
        setLanguageState(next);
        AsyncStorage.setItem(LANGUAGE_STORAGE_KEY, next.short).catch(() => {});
      },
      t: STRINGS[language.short],
    }),
    [language]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error('useLanguage must be used inside LanguageProvider');
  }
  return context;
}
