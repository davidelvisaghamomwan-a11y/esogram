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
    emailPlaceholder: string;
    namePlaceholder: string;
    notice: string;
    next: string;
    haveAccount: string;
    invalidUsername: string;
    invalidEmail: string;
    weakPassword: string;
    usernameTaken: string;
    emailTaken: string;
    failed: string;
  };
  forgotPassword: {
    title: string;
    promptEmail: string;
    cantReset: string;
    cantResetNotice: string;
    emailPlaceholder: string;
    submit: string;
    sent: string;
    or: string;
    facebook: string;
    facebookNotice: string;
    identifierPlaceholder: string;
    codePlaceholder: string;
    newPasswordPlaceholder: string;
    emailSent: string;
    noEmailOnFile: string;
    emailNotConfigured: string;
    emailSendFailed: string;
    invalidEmail: string;
    previewCodeLabel: string;
    submitCode: string;
    startOver: string;
    codeInvalid: string;
    weakPassword: string;
    failed: string;
    missingIdentifier: string;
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
      emailPlaceholder: 'Email address',
      namePlaceholder: 'Name (optional)',
      notice: 'By continuing you agree to keep it kind and to post only your own photos.',
      next: 'Create account',
      haveAccount: 'I already have an account',
      invalidUsername: 'Usernames are 3–30 letters, numbers, dots or underscores.',
      invalidEmail: 'Enter a valid email address.',
      weakPassword: 'Passwords need at least 8 characters.',
      usernameTaken: 'That username is taken.',
      emailTaken: 'That email address already has an account.',
      failed: 'Could not create the account. Try again.',
    },
    forgotPassword: {
      title: 'Find your account',
      promptEmail: 'Enter the email address or username on your account.',
      cantReset: "Can't reset your password?",
      cantResetNotice: 'If you cannot reset your password here, contact support.',
      emailPlaceholder: 'Email address or username',
      submit: 'Continue',
      sent: 'If an account matches, we sent password reset instructions.',
      or: 'OR',
      facebook: 'ⓕ︎ Log in with Facebook',
      facebookNotice: 'Facebook login is not connected yet.',
      identifierPlaceholder: 'Email or username',
      codePlaceholder: '6-digit code',
      newPasswordPlaceholder: 'New password (at least 8 characters)',
      emailSent: 'If that account has an email address, a 6-digit code is on its way to it.',
      noEmailOnFile: 'That account has no email address yet, so no code could be sent.',
      emailNotConfigured: 'Email delivery is not set up on this server yet.',
      emailSendFailed: 'The email could not be sent. Try again in a moment.',
      invalidEmail: 'Enter a valid email address.',
      previewCodeLabel: 'Preview build: the code is shown here because email delivery is not set up yet.',
      submitCode: 'Set new password',
      startOver: 'Use a different account',
      codeInvalid: 'That code is wrong or has expired.',
      weakPassword: 'Passwords need at least 8 characters.',
      failed: 'Could not reach the server. Try again.',
      missingIdentifier: 'Enter your username.',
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
      emailPlaceholder: 'Correo electrónico',
      namePlaceholder: 'Nombre (opcional)',
      notice: 'Al continuar aceptas ser amable y publicar solo tus propias fotos.',
      next: 'Crear cuenta',
      haveAccount: 'Ya tengo una cuenta',
      invalidUsername: 'El usuario debe tener de 3 a 30 letras, números, puntos o guiones bajos.',
      invalidEmail: 'Escribe un correo válido.',
      weakPassword: 'La contraseña necesita al menos 8 caracteres.',
      usernameTaken: 'Ese usuario ya está en uso.',
      emailTaken: 'Ese correo ya tiene una cuenta.',
      failed: 'No se pudo crear la cuenta. Inténtalo de nuevo.',
    },
    forgotPassword: {
      title: 'Encuentra tu cuenta',
      promptEmail: 'Escribe el correo o el usuario de tu cuenta.',
      cantReset: '¿No puedes restablecer tu contraseña?',
      cantResetNotice: 'Si no puedes restablecer tu contraseña aquí, contacta con soporte.',
      emailPlaceholder: 'Correo o usuario',
      submit: 'Continuar',
      sent: 'Si existe una cuenta, enviamos instrucciones para restablecer la contraseña.',
      or: 'O',
      facebook: 'ⓕ︎ Iniciar sesión con Facebook',
      facebookNotice: 'El inicio de sesión con Facebook aún no está conectado.',
      identifierPlaceholder: 'Correo o usuario',
      codePlaceholder: 'Código de 6 dígitos',
      newPasswordPlaceholder: 'Nueva contraseña (mínimo 8 caracteres)',
      emailSent: 'Si esa cuenta tiene un correo, le estamos enviando un código de 6 dígitos.',
      noEmailOnFile: 'Esa cuenta aún no tiene correo, así que no se pudo enviar ningún código.',
      emailNotConfigured: 'El envío de correos aún no está configurado en este servidor.',
      emailSendFailed: 'No se pudo enviar el correo. Inténtalo de nuevo en un momento.',
      invalidEmail: 'Escribe un correo válido.',
      previewCodeLabel: 'Versión de prueba: el código se muestra aquí porque aún no hay envío por correo.',
      submitCode: 'Guardar contraseña',
      startOver: 'Usar otra cuenta',
      codeInvalid: 'Ese código es incorrecto o ha caducado.',
      weakPassword: 'La contraseña necesita al menos 8 caracteres.',
      failed: 'No se pudo conectar con el servidor. Inténtalo de nuevo.',
      missingIdentifier: 'Escribe tu usuario.',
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
      emailPlaceholder: 'Adresse e-mail',
      namePlaceholder: 'Nom (facultatif)',
      notice: 'En continuant, tu t’engages à rester bienveillant et à ne publier que tes propres photos.',
      next: 'Créer un compte',
      haveAccount: "J'ai déjà un compte",
      invalidUsername: "Le nom d'utilisateur fait 3 à 30 lettres, chiffres, points ou tirets bas.",
      invalidEmail: 'Indique une adresse e-mail valide.',
      weakPassword: 'Le mot de passe doit contenir au moins 8 caractères.',
      usernameTaken: "Ce nom d'utilisateur est déjà pris.",
      emailTaken: 'Cette adresse e-mail a déjà un compte.',
      failed: 'Impossible de créer le compte. Réessaie.',
    },
    forgotPassword: {
      title: 'Trouve ton compte',
      promptEmail: "Indique l'adresse e-mail ou le nom d'utilisateur de ton compte.",
      cantReset: 'Impossible de réinitialiser ton mot de passe ?',
      cantResetNotice: 'Si tu ne peux pas réinitialiser ton mot de passe ici, contacte le support.',
      emailPlaceholder: "E-mail ou nom d'utilisateur",
      submit: 'Continuer',
      sent: 'Si un compte correspond, nous avons envoyé les instructions de réinitialisation.',
      or: 'OU',
      facebook: 'ⓕ︎ Se connecter avec Facebook',
      facebookNotice: "La connexion avec Facebook n'est pas encore disponible.",
      identifierPlaceholder: "E-mail ou nom d'utilisateur",
      codePlaceholder: 'Code à 6 chiffres',
      newPasswordPlaceholder: 'Nouveau mot de passe (8 caractères minimum)',
      emailSent: 'Si ce compte a une adresse e-mail, un code à 6 chiffres y est envoyé.',
      noEmailOnFile: "Ce compte n'a pas encore d'adresse e-mail, aucun code n'a donc pu être envoyé.",
      emailNotConfigured: "L'envoi d'e-mails n'est pas encore configuré sur ce serveur.",
      emailSendFailed: "L'e-mail n'a pas pu être envoyé. Réessaie dans un instant.",
      invalidEmail: 'Indique une adresse e-mail valide.',
      previewCodeLabel: "Version d'aperçu : le code s'affiche ici car l'envoi d'e-mails n'est pas encore configuré.",
      submitCode: 'Définir le mot de passe',
      startOver: 'Utiliser un autre compte',
      codeInvalid: 'Ce code est faux ou a expiré.',
      weakPassword: 'Le mot de passe doit contenir au moins 8 caractères.',
      failed: 'Impossible de joindre le serveur. Réessaie.',
      missingIdentifier: "Indique ton nom d'utilisateur.",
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
      emailPlaceholder: 'E-Mail-Adresse',
      namePlaceholder: 'Name (optional)',
      notice: 'Wenn du fortfährst, bleibst du freundlich und postest nur eigene Fotos.',
      next: 'Konto erstellen',
      haveAccount: 'Ich habe schon ein Konto',
      invalidUsername: 'Benutzernamen haben 3–30 Buchstaben, Zahlen, Punkte oder Unterstriche.',
      invalidEmail: 'Gib eine gültige E-Mail-Adresse ein.',
      weakPassword: 'Das Passwort braucht mindestens 8 Zeichen.',
      usernameTaken: 'Dieser Benutzername ist schon vergeben.',
      emailTaken: 'Diese E-Mail-Adresse hat schon ein Konto.',
      failed: 'Konto konnte nicht erstellt werden. Versuche es erneut.',
    },
    forgotPassword: {
      title: 'Konto finden',
      promptEmail: 'Gib die E-Mail-Adresse oder den Benutzernamen deines Kontos ein.',
      cantReset: 'Passwort lässt sich nicht zurücksetzen?',
      cantResetNotice: 'Wenn du dein Passwort hier nicht zurücksetzen kannst, kontaktiere den Support.',
      emailPlaceholder: 'E-Mail-Adresse oder Benutzername',
      submit: 'Weiter',
      sent: 'Wenn ein Konto passt, haben wir Anweisungen zum Zurücksetzen gesendet.',
      or: 'ODER',
      facebook: 'ⓕ︎ Mit Facebook anmelden',
      facebookNotice: 'Facebook-Anmeldung ist noch nicht verbunden.',
      identifierPlaceholder: 'E-Mail oder Benutzername',
      codePlaceholder: '6-stelliger Code',
      newPasswordPlaceholder: 'Neues Passwort (mindestens 8 Zeichen)',
      emailSent: 'Wenn es zu diesem Konto eine E-Mail-Adresse gibt, ist ein 6-stelliger Code unterwegs.',
      noEmailOnFile: 'Dieses Konto hat noch keine E-Mail-Adresse, deshalb konnte kein Code gesendet werden.',
      emailNotConfigured: 'E-Mail-Versand ist auf diesem Server noch nicht eingerichtet.',
      emailSendFailed: 'Die E-Mail konnte nicht gesendet werden. Versuche es gleich noch einmal.',
      invalidEmail: 'Gib eine gültige E-Mail-Adresse ein.',
      previewCodeLabel: 'Vorschau-Build: Der Code steht hier, weil noch kein E-Mail-Versand eingerichtet ist.',
      submitCode: 'Passwort speichern',
      startOver: 'Anderes Konto verwenden',
      codeInvalid: 'Der Code ist falsch oder abgelaufen.',
      weakPassword: 'Das Passwort braucht mindestens 8 Zeichen.',
      failed: 'Server nicht erreichbar. Versuche es erneut.',
      missingIdentifier: 'Gib deinen Benutzernamen ein.',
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
