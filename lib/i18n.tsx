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
    missing: string;
    wrong: string;
    failed: string;
  };
  createAccount: {
    title: string;
    helper: string;
    usernamePlaceholder: string;
    passwordPlaceholder: string;
    namePlaceholder: string;
    notice: string;
    next: string;
    haveAccount: string;
    invalidUsername: string;
    weakPassword: string;
    usernameTaken: string;
    failed: string;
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
    followingLabel: string;
    message: string;
    saved: string;
  };
  comments: {
    title: string;
    placeholder: string;
    post: string;
    empty: string;
  };
  upload: {
    title: string;
    emptyHint: string;
    choosePhoto: string;
    chooseVideo: string;
    takePhoto: string;
    remove: string;
    captionPlaceholder: string;
    tagsPlaceholder: string;
    share: string;
    uploading: string;
    previewNote: string;
    failed: string;
    tooLarge: string;
    tooLong: string;
    unsupportedType: string;
  };
  explore: {
    searchPlaceholder: string;
    empty: string;
  };
  search: {
    placeholder: string;
    people: string;
    tags: string;
    posts: string;
    noResults: string;
    suggestions: string;
    trending: string;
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
      missing: 'Enter your username and password.',
      wrong: 'Wrong username or password.',
      failed: 'Could not reach the server. Try again.',
    },
    createAccount: {
      title: 'Create your account',
      helper: 'Pick a username and a password. You can add a photo and a bio later.',
      usernamePlaceholder: 'Username',
      passwordPlaceholder: 'Password (at least 8 characters)',
      namePlaceholder: 'Name (optional)',
      notice: 'By continuing you agree to keep it kind and to post only your own photos.',
      next: 'Create account',
      haveAccount: 'I already have an account',
      invalidUsername: 'Usernames are 3–30 letters, numbers, dots or underscores.',
      weakPassword: 'Passwords need at least 8 characters.',
      usernameTaken: 'That username is taken.',
      failed: 'Could not create the account. Try again.',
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
      followingLabel: 'Following',
      message: 'Message',
      saved: 'Saved',
    },
    comments: {
      title: 'Comments',
      placeholder: 'Add a comment…',
      post: 'Post',
      empty: 'No comments yet.',
    },
    upload: {
      title: 'New post',
      emptyHint: 'Choose a photo or a video',
      choosePhoto: 'Choose photo',
      chooseVideo: 'Choose video',
      takePhoto: 'Take photo',
      remove: 'Remove',
      captionPlaceholder: 'Write a caption…',
      tagsPlaceholder: '#tags',
      share: 'Share',
      uploading: 'Sharing…',
      previewNote: 'Photos stay on this device until the API is connected. The post appears in your feed locally, not on a server.',
      failed: 'Could not publish. Try again.',
      tooLarge: 'That file is too large for a post.',
      tooLong: 'Videos can be at most 60 seconds.',
      unsupportedType: 'That file type is not supported.',
    },
    explore: {
      searchPlaceholder: 'Search people, tags and posts',
      empty: 'Nothing to explore yet.',
    },
    search: {
      placeholder: 'Search',
      people: 'People',
      tags: 'Tags',
      posts: 'Posts',
      noResults: 'No results found.',
      suggestions: 'Suggested for you',
      trending: 'Trending tags',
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
      missing: 'Escribe tu usuario y contraseña.',
      wrong: 'Usuario o contraseña incorrectos.',
      failed: 'No se pudo conectar con el servidor. Inténtalo de nuevo.',
    },
    createAccount: {
      title: 'Crea tu cuenta',
      helper: 'Elige un usuario y una contraseña. Puedes añadir una foto y una biografía después.',
      usernamePlaceholder: 'Usuario',
      passwordPlaceholder: 'Contraseña (mínimo 8 caracteres)',
      namePlaceholder: 'Nombre (opcional)',
      notice: 'Al continuar aceptas ser amable y publicar solo tus propias fotos.',
      next: 'Crear cuenta',
      haveAccount: 'Ya tengo una cuenta',
      invalidUsername: 'El usuario debe tener de 3 a 30 letras, números, puntos o guiones bajos.',
      weakPassword: 'La contraseña necesita al menos 8 caracteres.',
      usernameTaken: 'Ese usuario ya está en uso.',
      failed: 'No se pudo crear la cuenta. Inténtalo de nuevo.',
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
      followingLabel: 'Siguiendo',
      message: 'Mensaje',
      saved: 'Guardado',
    },
    comments: {
      title: 'Comentarios',
      placeholder: 'Añade un comentario…',
      post: 'Publicar',
      empty: 'Aún no hay comentarios.',
    },
    upload: {
      title: 'Nueva publicación',
      emptyHint: 'Elige una foto o un vídeo',
      choosePhoto: 'Elegir foto',
      chooseVideo: 'Elegir vídeo',
      takePhoto: 'Hacer foto',
      remove: 'Quitar',
      captionPlaceholder: 'Escribe un pie de foto…',
      tagsPlaceholder: '#etiquetas',
      share: 'Compartir',
      uploading: 'Compartiendo…',
      previewNote: 'Las fotos se quedan en este dispositivo hasta que se conecte la API. La publicación aparece solo en tu feed local, no en un servidor.',
      failed: 'No se pudo publicar. Inténtalo de nuevo.',
      tooLarge: 'Ese archivo es demasiado grande.',
      tooLong: 'Los vídeos pueden durar como máximo 60 segundos.',
      unsupportedType: 'Ese tipo de archivo no es compatible.',
    },
    explore: {
      searchPlaceholder: 'Busca personas, etiquetas y publicaciones',
      empty: 'Nada que explorar todavía.',
    },
    search: {
      placeholder: 'Buscar',
      people: 'Personas',
      tags: 'Etiquetas',
      posts: 'Publicaciones',
      noResults: 'No se encontraron resultados.',
      suggestions: 'Sugerencias para ti',
      trending: 'Etiquetas populares',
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
      missing: "Indique ton nom d'utilisateur et ton mot de passe.",
      wrong: "Nom d'utilisateur ou mot de passe incorrect.",
      failed: 'Impossible de joindre le serveur. Réessaie.',
    },
    createAccount: {
      title: 'Crée ton compte',
      helper: "Choisis un nom d'utilisateur et un mot de passe. Tu pourras ajouter une photo et une bio plus tard.",
      usernamePlaceholder: "Nom d'utilisateur",
      passwordPlaceholder: 'Mot de passe (8 caractères minimum)',
      namePlaceholder: 'Nom (facultatif)',
      notice: 'En continuant, tu t’engages à rester bienveillant et à ne publier que tes propres photos.',
      next: 'Créer un compte',
      haveAccount: "J'ai déjà un compte",
      invalidUsername: "Le nom d'utilisateur fait 3 à 30 lettres, chiffres, points ou tirets bas.",
      weakPassword: 'Le mot de passe doit contenir au moins 8 caractères.',
      usernameTaken: "Ce nom d'utilisateur est déjà pris.",
      failed: 'Impossible de créer le compte. Réessaie.',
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
      followingLabel: 'Abonné',
      message: 'Message',
      saved: 'Enregistré',
    },
    comments: {
      title: 'Commentaires',
      placeholder: 'Ajouter un commentaire…',
      post: 'Publier',
      empty: 'Aucun commentaire pour le moment.',
    },
    upload: {
      title: 'Nouvelle publication',
      emptyHint: 'Choisis une photo ou une vidéo',
      choosePhoto: 'Choisir une photo',
      chooseVideo: 'Choisir une vidéo',
      takePhoto: 'Prendre une photo',
      remove: 'Retirer',
      captionPlaceholder: 'Écris une légende…',
      tagsPlaceholder: '#mots-clés',
      share: 'Publier',
      uploading: 'Publication…',
      previewNote: "Les photos restent sur cet appareil jusqu'à la connexion de l'API. La publication n'apparaît que dans ton fil local, pas sur un serveur.",
      failed: 'Publication impossible. Réessaie.',
      tooLarge: 'Ce fichier est trop volumineux.',
      tooLong: 'Les vidéos ne peuvent pas dépasser 60 secondes.',
      unsupportedType: "Ce type de fichier n'est pas pris en charge.",
    },
    explore: {
      searchPlaceholder: 'Rechercher des personnes, tags et publications',
      empty: "Rien à explorer pour l'instant.",
    },
    search: {
      placeholder: 'Rechercher',
      people: 'Personnes',
      tags: 'Tags',
      posts: 'Publications',
      noResults: 'Aucun résultat.',
      suggestions: 'Suggéré pour toi',
      trending: 'Tags populaires',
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
      missing: 'Gib Benutzername und Passwort ein.',
      wrong: 'Benutzername oder Passwort ist falsch.',
      failed: 'Server nicht erreichbar. Versuche es erneut.',
    },
    createAccount: {
      title: 'Erstelle dein Konto',
      helper: 'Wähle einen Benutzernamen und ein Passwort. Foto und Bio kannst du später ergänzen.',
      usernamePlaceholder: 'Benutzername',
      passwordPlaceholder: 'Passwort (mindestens 8 Zeichen)',
      namePlaceholder: 'Name (optional)',
      notice: 'Wenn du fortfährst, bleibst du freundlich und postest nur eigene Fotos.',
      next: 'Konto erstellen',
      haveAccount: 'Ich habe schon ein Konto',
      invalidUsername: 'Benutzernamen haben 3–30 Buchstaben, Zahlen, Punkte oder Unterstriche.',
      weakPassword: 'Das Passwort braucht mindestens 8 Zeichen.',
      usernameTaken: 'Dieser Benutzername ist schon vergeben.',
      failed: 'Konto konnte nicht erstellt werden. Versuche es erneut.',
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
      followingLabel: 'Gefolgt',
      message: 'Nachricht',
      saved: 'Gespeichert',
    },
    comments: {
      title: 'Kommentare',
      placeholder: 'Kommentar hinzufügen…',
      post: 'Posten',
      empty: 'Noch keine Kommentare.',
    },
    upload: {
      title: 'Neuer Beitrag',
      emptyHint: 'Wähle ein Foto oder ein Video',
      choosePhoto: 'Foto wählen',
      chooseVideo: 'Video wählen',
      takePhoto: 'Foto aufnehmen',
      remove: 'Entfernen',
      captionPlaceholder: 'Beschreibung schreiben…',
      tagsPlaceholder: '#schlagwörter',
      share: 'Teilen',
      uploading: 'Wird geteilt…',
      previewNote: 'Fotos bleiben auf diesem Gerät, bis die API verbunden ist. Der Beitrag erscheint nur in deinem lokalen Feed, nicht auf einem Server.',
      failed: 'Veröffentlichen fehlgeschlagen. Versuche es erneut.',
      tooLarge: 'Diese Datei ist zu groß.',
      tooLong: 'Videos dürfen höchstens 60 Sekunden lang sein.',
      unsupportedType: 'Dieser Dateityp wird nicht unterstützt.',
    },
    explore: {
      searchPlaceholder: 'Personen, Tags und Beiträge suchen',
      empty: 'Noch nichts zu entdecken.',
    },
    search: {
      placeholder: 'Suchen',
      people: 'Personen',
      tags: 'Tags',
      posts: 'Beiträge',
      noResults: 'Keine Ergebnisse gefunden.',
      suggestions: 'Für dich vorgeschlagen',
      trending: 'Beliebte Tags',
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
