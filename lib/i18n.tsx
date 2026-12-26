import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';
import { getLocales } from 'expo-localization';
import { apiRequest } from '@/lib/api';
import {
  loadLanguagePreference,
  phoneLanguageCode,
  resolveLanguage,
  saveLanguagePreference,
  type LanguagePreference,
} from '@/lib/languagePreference';

/**
 * 20 supported languages. English, Spanish, French and German use bundled
 * strings; the others are translated on demand through the Worker and cached
 * on-device when the signed-in user has translation access.
 */
export const LANGUAGES = [
  { label: 'English (US)', short: 'English(US)', code: 'en' },
  { label: 'Español (España)', short: 'Español', code: 'es' },
  { label: 'Français (France)', short: 'Français', code: 'fr' },
  { label: 'Deutsch', short: 'Deutsch', code: 'de' },
  { label: 'Português (Brasil)', short: 'Português', code: 'pt' },
  { label: 'Italiano', short: 'Italiano', code: 'it' },
  { label: 'Nederlands', short: 'Nederlands', code: 'nl' },
  { label: 'Türkçe', short: 'Türkçe', code: 'tr' },
  { label: 'Polski', short: 'Polski', code: 'pl' },
  { label: 'Svenska', short: 'Svenska', code: 'sv' },
  { label: 'Norsk', short: 'Norsk', code: 'no' },
  { label: 'Dansk', short: 'Dansk', code: 'da' },
  { label: 'Suomi', short: 'Suomi', code: 'fi' },
  { label: 'Русский', short: 'Русский', code: 'ru' },
  { label: 'Українська', short: 'Українська', code: 'uk' },
  { label: 'العربية', short: 'العربية', code: 'ar' },
  { label: 'हिन्दी', short: 'हिन्दी', code: 'hi' },
  { label: '日本語', short: '日本語', code: 'ja' },
  { label: '한국어', short: '한국어', code: 'ko' },
  { label: '中文 (简体)', short: '中文', code: 'zh' },
] as const;

export type Language = (typeof LANGUAGES)[number];
export type LanguageKey = Language['short'];

/** Local labels for the editor's filter picker. Preset names remain stable identifiers. */
export function filterPickerStrings(code: string) {
  const labels = {
    en: { tabs: ['Trending', 'Portrait', 'Landscape', 'Food', 'Life', 'Retro', 'Limit', 'B&W'], none: 'No filter', filter: 'Filter' },
    es: { tabs: ['Tendencias', 'Retrato', 'Paisaje', 'Comida', 'Vida', 'Retro', 'Límite', 'B y N'], none: 'Sin filtro', filter: 'Filtro' },
    fr: { tabs: ['Tendances', 'Portrait', 'Paysage', 'Cuisine', 'Vie', 'Rétro', 'Limite', 'N et B'], none: 'Sans filtre', filter: 'Filtre' },
    de: { tabs: ['Trends', 'Porträt', 'Landschaft', 'Essen', 'Leben', 'Retro', 'Limit', 'S&W'], none: 'Kein Filter', filter: 'Filter' },
    pt: { tabs: ['Em alta', 'Retrato', 'Paisagem', 'Comida', 'Vida', 'Retrô', 'Limite', 'P&B'], none: 'Sem filtro', filter: 'Filtro' },
    ar: { tabs: ['الرائج', 'صور شخصية', 'مناظر طبيعية', 'طعام', 'الحياة', 'قديم', 'الحد', 'أبيض وأسود'], none: 'بدون فلتر', filter: 'فلتر' },
  } as const;
  return labels[code as keyof typeof labels] ?? labels.en;
}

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
    noProfile: string;
    notConfigured: string;
    linkUsername: string;
    linkAction: string;
    linkCancel: string;
    linkMissing: string;
    linkWrong: string;
    linkAlready: string;
    twoFactorNotice: string;
    twoFactorPlaceholder: string;
    twoFactorSubmit: string;
    twoFactorBack: string;
    linkEmailMismatch: string;
    linkVerifyNeeded: string;
    linkVerifySend: string;
    linkVerifyDone: string;
    linkVerifySent: string;
    noAccount: string;
    signUp: string;
    show: string;
    hide: string;
    or: string;
    facebook: string;
    facebookSoon: string;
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
    haveAccountLink: string;
    logIn: string;
    terms: string;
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
    submit: string;
    sent: string;
    or: string;
    facebook: string;
    facebookNotice: string;
    identifierPlaceholder: string;
    invalidEmail: string;
    startOver: string;
    failed: string;
    missingIdentifier: string;
    create: string;
    back: string;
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
    minutesAgo: string;
    hoursAgo: string;
    addComment: string;
    notificationsEmpty: string;
    messagesEmpty: string;
    shareFailed: string;
    optionsSoon: string;
    noPosts: string;
    more: string;
    likedBy: string;
    and: string;
    others: string;
    sponsored: string;
    savePost: string;
    unsavePost: string;
    sharePost: string;
    report: string;
    cancel: string;
    reported: string;
    play: string;
    pause: string;
    mute: string;
    unmute: string;
    deletePost: string;
    deleteTitle: string;
    deleteBody: string;
    deleted: string;
    deleteFailed: string;
  };
  editProfile: {
    title: string;
    cancel: string;
    save: string;
    saving: string;
    failed: string;
    photoFailed: string;
    changePhoto: string;
    photoUploading: string;
    name: string;
    namePlaceholder: string;
    bio: string;
    bioPlaceholder: string;
    website: string;
    websitePlaceholder: string;
  };
  story: {
    reply: string;
    replySent: string;
    context: string;
    coverage: string;
    keyFacts: string;
    sources: string;
    howItWorks: string;
    howTap: string;
    howHold: string;
    howTimer: string;
    howLink: string;
    tapDetails: string;
    shareFailed: string;
    reactionSent: string;
    paused: string;
    noStories: string;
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
    signOut: string;
    appearance: string;
    system: string;
    light: string;
    dark: string;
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
    videoLimit: string;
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
  soundPicker: {
    hot: string;
    forYou: string;
    favorites: string;
    recent: string;
    sound: string;
    volume: string;
    original: string;
    done: string;
    cancel: string;
    searchPlaceholder: string;
    post: string;
    posts: string;
    noSounds: string;
    noSaved: string;
    noRecent: string;
    noMusic: string;
    searchPrompt: string;
  };
  editor: {
    autocut: {
      title: string;
      pill: string;
      beat15s: string;
      fastPunch: string;
      slowCinematic: string;
      original: string;
      reset: string;
      apply: string;
      hint: string;
    };
    volume: {
      addedSound: string;
      originalSound: string;
      voiceover: string;
      ducking: string;
    };
    soundTrim: {
      trim: string;
      title: string;
      use: string;
      windowHint: string;
    };
    attach: {
      title: string;
      stickers: string;
      mention: string;
      poll: string;
      link: string;
      mentionHint: string;
      mentionEmpty: string;
      pollQuestion: string;
      pollOptionA: string;
      pollOptionB: string;
      addPoll: string;
      linkUrl: string;
      linkLabel: string;
      addLink: string;
      add: string;
    };
    rotate: {
      label: string;
      toast: string;
    };
    captions: {
      generate: string;
      generating: string;
      error: string;
      empty: string;
      tooLarge: string;
      needVideo: string;
      noSpeech: string;
      signIn: string;
      unconfigured: string;
      unavailable: string;
    };
  };
  // Optional so the static tables that predate it still typecheck; the screen falls back to English.
  languageSettings?: {
    title: string;
    search: string;
    sectionTitle: string;
    phoneDefault: string;
    phoneDefaultSubtitle: string;
    current: string;
    noMatch: string;
    footer: string;
    noteFollowingPhone: string;
    noteManual: string;
    changed: string;
  };
};

export const STRINGS: Partial<Record<LanguageKey, Strings>> = {
  'English(US)': {
    login: {
      menuTitle: 'Choose your language',
      changeLanguage: 'Change language',
      username: 'Email address',
      password: 'Password',
      submit: 'Log in',
      forgot: 'Forgot Password?',
      create: 'Create new account',
      missing: 'Enter your email address and password.',
      wrong: 'Wrong email or password.',
      failed: 'Could not reach the server. Try again.',
      noProfile: 'Your sign-in is ready, but your Esogram profile is missing. Create a profile or link your old account.',
      notConfigured: 'Sign-in is not set up in this build yet.',
      linkUsername: 'Old username',
      linkAction: 'Link old account',
      linkCancel: 'Not now',
      linkMissing: 'Enter your old username.',
      linkWrong: 'No old account with that username.',
      linkAlready: 'That old account is linked to another sign-in. Sign in with the method you used before, or with its email and password.',
      twoFactorNotice:
        'Two-factor authentication is on. Enter the 6-digit code from your authenticator app, or one spare code.',
      twoFactorPlaceholder: 'Code',
      twoFactorSubmit: 'Confirm code',
      twoFactorBack: 'Back to log in',
      linkEmailMismatch: 'That username does not use this email address.',
      linkVerifyNeeded: 'Verify your email address first. Then you can link your old account.',
      linkVerifySend: 'Send verification link',
      linkVerifyDone: 'I verified my email',
      linkVerifySent: 'Link sent. Open it, then press "I verified my email".',
      noAccount: "Don't have an account?",
      signUp: 'Sign up',
      show: 'Show',
      hide: 'Hide',
      or: 'OR',
      facebook: 'Log in with Facebook',
      facebookSoon: 'Facebook sign-in is not set up yet.',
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
      haveAccountLink: 'Have an account?',
      logIn: 'Log in',
      terms: 'By signing up, you agree to our Terms, Data Policy and Cookies Policy.',
      invalidUsername: 'Usernames are 3–30 letters, numbers, dots or underscores.',
      invalidEmail: 'Enter a valid email address.',
      weakPassword: 'Passwords need at least 8 characters.',
      usernameTaken: 'That username is taken.',
      emailTaken: 'That email address already has an account. Sign in to it instead.',
      failed: 'Could not create the account. Try again.',
    },
    forgotPassword: {
      title: 'Trouble Logging In?',
      promptEmail: "Enter your email address and we'll send you a link to get back into your account.",
      cantReset: "Can't reset your password?",
      cantResetNotice: 'If you cannot reset your password here, contact support.',
      submit: 'Send Login Link',
      sent: 'Link sent. Open the email and follow the link to set a new password.',
      or: 'OR',
      facebook: 'ⓕ︎ Log in with Facebook',
      facebookNotice: 'Facebook login is not connected yet.',
      identifierPlaceholder: 'Email address',
      invalidEmail: 'Enter a valid email address.',
      startOver: 'Use a different account',
      failed: 'Could not reach the server. Try again.',
      missingIdentifier: 'Enter your email address.',
      create: 'Create New Account',
      back: 'Back To Login',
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
      minutesAgo: 'min ago',
      hoursAgo: 'h ago',
      addComment: 'Add a comment…',
      notificationsEmpty: 'No new activity yet.',
      messagesEmpty: 'Direct messages are not ready yet.',
      shareFailed: 'Could not share this post.',
      optionsSoon: 'Post options are not ready yet.',
      noPosts: 'No posts yet. Pull down to refresh.',
      more: 'more',
      likedBy: 'Liked by',
      and: 'and',
      others: 'others',
      sponsored: 'Sponsored',
      savePost: 'Save post',
      unsavePost: 'Remove from saved',
      sharePost: 'Share post',
      report: 'Report',
      cancel: 'Cancel',
      reported: 'Report sent. Thanks.',
      play: 'Play',
      pause: 'Pause',
      mute: 'Mute',
      unmute: 'Unmute',
      deletePost: 'Delete post',
      deleteTitle: 'Delete post?',
      deleteBody: 'The post moves to your archive and leaves your profile and the feed.',
      deleted: 'Post moved to archive.',
      deleteFailed: 'Could not delete the post. Try again.',
    },
    story: {
      reply: 'Send message…',
      replySent: 'Reply sent.',
      context: 'Story & Fact Context',
      coverage: 'Media coverage',
      keyFacts: 'Key facts',
      sources: 'Sources',
      howItWorks: 'How it works',
      howTap: 'Tap the left or right side to move between slides.',
      howHold: 'Hold a slide to pause it.',
      howTimer: 'Each slide plays for 5 seconds, then the next one starts.',
      howLink: 'A story can point to the post or article that started it.',
      tapDetails: 'Tap to view details',
      shareFailed: 'Could not share this story.',
      reactionSent: 'Reaction sent.',
      paused: 'Paused',
      noStories: 'No stories right now. Pull down on the feed to refresh.',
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
      signOut: 'Log out',
      appearance: 'Appearance',
      system: 'System',
      light: 'Light',
      dark: 'Dark',
    },
    editProfile: {
      title: 'Edit profile',
      cancel: 'Cancel',
      save: 'Save',
      saving: 'Saving…',
      failed: 'Could not save the profile. Try again.',
      photoFailed: 'Could not change the photo.',
      changePhoto: 'Change profile photo',
      photoUploading: 'Uploading…',
      name: 'Name',
      namePlaceholder: 'Your name',
      bio: 'Bio',
      bioPlaceholder: 'Tell people about yourself',
      website: 'Website',
      websitePlaceholder: 'https://',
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
      videoLimit: 'Videos: up to 60 seconds and 60 MB, MP4, MOV or WebM.',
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
    soundPicker: {
      hot: 'Hot',
      forYou: 'For You',
      favorites: 'Favorites',
      recent: 'Recent',
      sound: 'Sound',
      volume: 'Volume',
      original: 'Original',
      done: 'Done',
      cancel: 'Cancel',
      searchPlaceholder: 'Search music and artists',
      post: 'post',
      posts: 'posts',
      noSounds: 'No sounds found.',
      noSaved: 'No saved music yet.',
      noRecent: 'No recent music yet.',
      noMusic: 'No music found.',
      searchPrompt: 'Type a song or artist to search.',
    },
    editor: {
      autocut: {
        title: 'AutoCut',
        pill: 'AutoCut',
        beat15s: 'Beat 15s',
        fastPunch: 'Fast punch',
        slowCinematic: 'Slow cinematic',
        original: 'Original',
        reset: 'Reset to Original',
        apply: 'Apply',
        hint: 'Choose a cut preset. Overlays, text and sound stay as they are.',
      },
      volume: {
        addedSound: 'Added sound',
        originalSound: 'Original sound',
        voiceover: 'Voiceover',
        ducking: 'Duck audio under voiceover',
      },
      soundTrim: {
        trim: 'Trim',
        title: 'Sound start',
        use: 'Use',
        windowHint: 'Choose where the song starts (0:00–0:30).',
      },
      attach: {
        title: 'Add to video',
        stickers: 'Stickers',
        mention: 'Mention',
        poll: 'Poll',
        link: 'Link',
        mentionHint: 'Search people',
        mentionEmpty: 'No people found.',
        pollQuestion: 'Ask a question',
        pollOptionA: 'Option 1',
        pollOptionB: 'Option 2',
        addPoll: 'Add poll',
        linkUrl: 'Web link',
        linkLabel: 'Link text',
        addLink: 'Add link',
        add: 'Add',
      },
      rotate: {
        label: 'Rotate',
        toast: 'Rotated',
      },
      captions: {
        generate: 'Auto captions',
        generating: 'Generating captions...',
        error: 'Captions could not be generated. Type them below.',
        empty: 'No captions yet.',
        tooLarge: 'This clip is too large for auto captions. Use a clip under 25 MB.',
        needVideo: 'Auto captions need a video clip.',
        noSpeech: 'No speech was found in this clip.',
        signIn: 'Sign in again to use auto captions.',
        unconfigured: 'Auto captions are not set up on the server. Type the captions below.',
        unavailable: 'Auto captions are not available right now. Try again later or type the captions below.',
      },
    },
    languageSettings: {
      title: 'Language',
      search: 'Search languages',
      sectionTitle: 'Languages',
      phoneDefault: 'Phone default (System)',
      phoneDefaultSubtitle: 'Follows your phone language',
      current: 'Current',
      noMatch: 'No language matches that search.',
      footer: 'Translations load in the background when available. English is used if a translation cannot be loaded.',
      noteFollowingPhone: 'The app follows your phone language. Phone languages that are not supported use English.',
      noteManual: 'Your choice is kept on this device. Choose Phone default to follow your phone again.',
      changed: 'App language updated.',
    },
  },
  'Español': {
    login: {
      menuTitle: 'Elige tu idioma',
      changeLanguage: 'Cambiar idioma',
      username: 'Correo electrónico',
      password: 'Contraseña',
      submit: 'Iniciar sesión',
      forgot: '¿Olvidaste tu contraseña?',
      create: 'Crear cuenta nueva',
      missing: 'Escribe tu correo y tu contraseña.',
      wrong: 'Correo o contraseña incorrectos.',
      failed: 'No se pudo conectar con el servidor. Inténtalo de nuevo.',
      noProfile: 'Tu acceso está listo, pero falta tu perfil de Esogram. Crea un perfil o vincula tu cuenta antigua.',
      notConfigured: 'El inicio de sesión aún no está configurado en esta versión.',
      linkUsername: 'Usuario antiguo',
      linkAction: 'Vincular cuenta antigua',
      linkCancel: 'Ahora no',
      linkMissing: 'Escribe tu usuario antiguo.',
      linkWrong: 'No hay ninguna cuenta antigua con ese usuario.',
      linkAlready: 'Esa cuenta antigua ya está vinculada a otro acceso. Entra con el método que usaste antes, o con su correo y contraseña.',
      twoFactorNotice:
        'La verificación en dos pasos está activada. Escribe el código de 6 dígitos de tu app de autenticación, o un código de repuesto.',
      twoFactorPlaceholder: 'Code',
      twoFactorSubmit: 'Confirmar código',
      twoFactorBack: 'Volver al inicio de sesión',
      linkEmailMismatch: 'Ese usuario no usa este correo electrónico.',
      linkVerifyNeeded: 'Primero verifica tu correo electrónico. Después podrás vincular tu cuenta antigua.',
      linkVerifySend: 'Enviar enlace de verificación',
      linkVerifyDone: 'Ya verifiqué mi correo',
      linkVerifySent: 'Enlace enviado. Ábrelo y pulsa "Ya verifiqué mi correo".',
      noAccount: '¿No tienes una cuenta?',
      signUp: 'Regístrate',
      show: 'Ver',
      hide: 'Ocultar',
      or: 'O',
      facebook: 'Iniciar sesión con Facebook',
      facebookSoon: 'El inicio de sesión con Facebook aún no está disponible.',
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
      haveAccountLink: '¿Tienes una cuenta?',
      logIn: 'Iniciar sesión',
      terms: 'Al registrarte, aceptas nuestras Condiciones, la Política de datos y la Política de cookies.',
      invalidUsername: 'El usuario debe tener de 3 a 30 letras, números, puntos o guiones bajos.',
      invalidEmail: 'Escribe un correo válido.',
      weakPassword: 'La contraseña necesita al menos 8 caracteres.',
      usernameTaken: 'Ese usuario ya está en uso.',
      emailTaken: 'Ese correo ya tiene una cuenta. Inicia sesión con ella.',
      failed: 'No se pudo crear la cuenta. Inténtalo de nuevo.',
    },
    forgotPassword: {
      title: '¿Problemas para iniciar sesión?',
      promptEmail: 'Escribe tu correo y te enviaremos un enlace para recuperar tu cuenta.',
      cantReset: '¿No puedes restablecer tu contraseña?',
      cantResetNotice: 'Si no puedes restablecer tu contraseña aquí, contacta con soporte.',
      submit: 'Enviar enlace de acceso',
      sent: 'Enlace enviado. Abre el correo y sigue el enlace para crear una contraseña nueva.',
      or: 'O',
      facebook: 'ⓕ︎ Iniciar sesión con Facebook',
      facebookNotice: 'El inicio de sesión con Facebook aún no está conectado.',
      identifierPlaceholder: 'Correo electrónico',
      invalidEmail: 'Escribe un correo válido.',
      startOver: 'Usar otra cuenta',
      failed: 'No se pudo conectar con el servidor. Inténtalo de nuevo.',
      missingIdentifier: 'Escribe tu correo.',
      create: 'Crear cuenta nueva',
      back: 'Volver al inicio de sesión',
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
      minutesAgo: 'min',
      hoursAgo: 'h',
      addComment: 'Añade un comentario…',
      notificationsEmpty: 'Aún no hay actividad nueva.',
      messagesEmpty: 'Los mensajes directos aún no están listos.',
      shareFailed: 'No se pudo compartir esta publicación.',
      optionsSoon: 'Las opciones de la publicación aún no están listas.',
      noPosts: 'Aún no hay publicaciones. Desliza para actualizar.',
      more: 'más',
      likedBy: 'Le gusta a',
      and: 'y',
      others: 'personas más',
      sponsored: 'Patrocinado',
      savePost: 'Guardar publicación',
      unsavePost: 'Quitar de guardados',
      sharePost: 'Compartir publicación',
      report: 'Denunciar',
      cancel: 'Cancelar',
      reported: 'Denuncia enviada. Gracias.',
      play: 'Reproducir',
      pause: 'Pausar',
      mute: 'Silenciar',
      unmute: 'Activar sonido',
      deletePost: 'Eliminar publicación',
      deleteTitle: '¿Eliminar publicación?',
      deleteBody: 'La publicación pasa a tu archivo y desaparece de tu perfil y del inicio.',
      deleted: 'Publicación movida al archivo.',
      deleteFailed: 'No se pudo eliminar la publicación. Inténtalo de nuevo.',
    },
    story: {
      reply: 'Enviar mensaje…',
      replySent: 'Respuesta enviada.',
      context: 'Contexto de la historia',
      coverage: 'Cobertura de medios',
      keyFacts: 'Datos clave',
      sources: 'Fuentes',
      howItWorks: 'Cómo funciona',
      howTap: 'Toca la izquierda o la derecha para cambiar de diapositiva.',
      howHold: 'Mantén pulsada una diapositiva para pausarla.',
      howTimer: 'Cada diapositiva dura 5 segundos y luego empieza la siguiente.',
      howLink: 'Una historia puede enlazar con la publicación o el artículo que la originó.',
      tapDetails: 'Toca para ver los detalles',
      shareFailed: 'No se pudo compartir esta historia.',
      reactionSent: 'Reacción enviada.',
      paused: 'En pausa',
      noStories: 'No hay historias ahora. Desliza el inicio para actualizar.',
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
      signOut: 'Cerrar sesión',
      appearance: 'Apariencia',
      system: 'Sistema',
      light: 'Claro',
      dark: 'Oscuro',
    },
    editProfile: {
      title: 'Editar perfil',
      cancel: 'Cancelar',
      save: 'Guardar',
      saving: 'Guardando…',
      failed: 'No se pudo guardar el perfil. Inténtalo de nuevo.',
      photoFailed: 'No se pudo cambiar la foto.',
      changePhoto: 'Cambiar foto de perfil',
      photoUploading: 'Subiendo…',
      name: 'Nombre',
      namePlaceholder: 'Tu nombre',
      bio: 'Biografía',
      bioPlaceholder: 'Cuenta algo sobre ti',
      website: 'Sitio web',
      websitePlaceholder: 'https://ejemplo.com',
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
      videoLimit: 'Videos: hasta 60 segundos y 60 MB, MP4, MOV o WebM.',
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
    soundPicker: {
      hot: 'Populares',
      forYou: 'Para ti',
      favorites: 'Favoritos',
      recent: 'Recientes',
      sound: 'Sonido',
      volume: 'Volumen',
      original: 'Original',
      done: 'Listo',
      cancel: 'Cancelar',
      searchPlaceholder: 'Busca música y artistas',
      post: 'publicación',
      posts: 'publicaciones',
      noSounds: 'No se encontraron sonidos.',
      noSaved: 'Aún no hay música guardada.',
      noRecent: 'Aún no hay música reciente.',
      noMusic: 'No se encontró música.',
      searchPrompt: 'Escribe una canción o artista para buscar.',
    },
    editor: {
      autocut: {
        title: 'AutoCut',
        pill: 'AutoCut',
        beat15s: 'Beat 15s',
        fastPunch: 'Golpe rápido',
        slowCinematic: 'Cine lento',
        original: 'Original',
        reset: 'Restablecer a original',
        apply: 'Aplicar',
        hint: 'Elige un ajuste de corte. Las capas, el texto y el sonido se mantienen.',
      },
      volume: {
        addedSound: 'Sonido añadido',
        originalSound: 'Sonido original',
        voiceover: 'Voz en off',
        ducking: 'Bajar audio bajo la voz',
      },
      soundTrim: {
        trim: 'Recortar',
        title: 'Inicio del sonido',
        use: 'Usar',
        windowHint: 'Elige dónde empieza la canción (0:00–0:30).',
      },
      attach: {
        title: 'Añadir al video',
        stickers: 'Stickers',
        mention: 'Mención',
        poll: 'Encuesta',
        link: 'Enlace',
        mentionHint: 'Buscar personas',
        mentionEmpty: 'No se encontraron personas.',
        pollQuestion: 'Haz una pregunta',
        pollOptionA: 'Opción 1',
        pollOptionB: 'Opción 2',
        addPoll: 'Añadir encuesta',
        linkUrl: 'Enlace web',
        linkLabel: 'Texto del enlace',
        addLink: 'Añadir enlace',
        add: 'Añadir',
      },
      rotate: {
        label: 'Girar',
        toast: 'Girado',
      },
      captions: {
        generate: 'Subtítulos automáticos',
        generating: 'Generando subtítulos...',
        error: 'No se pudieron generar los subtítulos. Escríbelos abajo.',
        empty: 'Aún no hay subtítulos.',
        tooLarge: 'Este clip es demasiado grande para subtítulos automáticos. Usa un clip de menos de 25 MB.',
        needVideo: 'Los subtítulos automáticos necesitan un video.',
        noSpeech: 'No se encontró voz en este clip.',
        signIn: 'Vuelve a iniciar sesión para usar los subtítulos automáticos.',
        unconfigured: 'Los subtítulos automáticos no están configurados en el servidor. Escríbelos abajo.',
        unavailable: 'Los subtítulos automáticos no están disponibles ahora. Inténtalo más tarde o escríbelos abajo.',
      },
    },
  },
  'Français': {
    login: {
      menuTitle: 'Choisissez votre langue',
      changeLanguage: 'Changer de langue',
      username: 'Adresse e-mail',
      password: 'Mot de passe',
      submit: 'Se connecter',
      forgot: 'Mot de passe oublié ?',
      create: 'Créer un compte',
      missing: 'Indique ton adresse e-mail et ton mot de passe.',
      wrong: 'E-mail ou mot de passe incorrect.',
      failed: 'Impossible de joindre le serveur. Réessaie.',
      noProfile: "Votre connexion est prête, mais votre profil Esogram manque. Créez un profil ou associez votre ancien compte.",
      notConfigured: "La connexion n'est pas encore configurée dans cette version.",
      linkUsername: "Ancien nom d'utilisateur",
      linkAction: "Lier l'ancien compte",
      linkCancel: 'Plus tard',
      linkMissing: "Indique ton ancien nom d'utilisateur.",
      linkWrong: "Aucun ancien compte avec ce nom d'utilisateur.",
      linkAlready: "Cet ancien compte est déjà lié à une autre connexion. Connecte-toi avec la méthode utilisée avant, ou avec son e-mail et son mot de passe.",
      twoFactorNotice:
        'La validation en deux étapes est activée. Saisis le code à 6 chiffres de ton application, ou un code de secours.',
      twoFactorPlaceholder: 'Code',
      twoFactorSubmit: 'Confirmer le code',
      twoFactorBack: 'Retour à la connexion',
      linkEmailMismatch: "Ce nom d'utilisateur n'utilise pas cette adresse e-mail.",
      linkVerifyNeeded: "Vérifie d'abord ton adresse e-mail. Tu pourras ensuite lier ton ancien compte.",
      linkVerifySend: 'Envoyer le lien de vérification',
      linkVerifyDone: "J'ai vérifié mon e-mail",
      linkVerifySent: "Lien envoyé. Ouvre-le, puis appuie sur « J'ai vérifié mon e-mail ».",
      noAccount: "Pas encore de compte ?",
      signUp: "S'inscrire",
      show: 'Voir',
      hide: 'Masquer',
      or: 'OU',
      facebook: 'Se connecter avec Facebook',
      facebookSoon: "La connexion avec Facebook n'est pas encore prête.",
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
      haveAccountLink: 'Tu as déjà un compte ?',
      logIn: 'Se connecter',
      terms: "En t'inscrivant, tu acceptes nos Conditions, notre Politique de données et notre Politique de cookies.",
      invalidUsername: "Le nom d'utilisateur fait 3 à 30 lettres, chiffres, points ou tirets bas.",
      invalidEmail: 'Indique une adresse e-mail valide.',
      weakPassword: 'Le mot de passe doit contenir au moins 8 caractères.',
      usernameTaken: "Ce nom d'utilisateur est déjà pris.",
      emailTaken: 'Cette adresse e-mail a déjà un compte. Connecte-toi avec.',
      failed: 'Impossible de créer le compte. Réessaie.',
    },
    forgotPassword: {
      title: 'Problème de connexion ?',
      promptEmail: 'Entre ton adresse e-mail et nous t’enverrons un lien pour retrouver ton compte.',
      cantReset: 'Impossible de réinitialiser ton mot de passe ?',
      cantResetNotice: 'Si tu ne peux pas réinitialiser ton mot de passe ici, contacte le support.',
      submit: 'Envoyer le lien',
      sent: 'Lien envoyé. Ouvre l’e-mail et suis le lien pour choisir un nouveau mot de passe.',
      or: 'OU',
      facebook: 'ⓕ︎ Se connecter avec Facebook',
      facebookNotice: "La connexion avec Facebook n'est pas encore disponible.",
      identifierPlaceholder: 'Adresse e-mail',
      invalidEmail: 'Indique une adresse e-mail valide.',
      startOver: 'Utiliser un autre compte',
      failed: 'Impossible de joindre le serveur. Réessaie.',
      missingIdentifier: 'Indique ton adresse e-mail.',
      create: 'Créer un compte',
      back: 'Retour à la connexion',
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
      minutesAgo: 'min',
      hoursAgo: 'h',
      addComment: 'Ajouter un commentaire…',
      notificationsEmpty: "Pas encore d'activité.",
      messagesEmpty: "Les messages privés ne sont pas encore prêts.",
      shareFailed: 'Impossible de partager cette publication.',
      optionsSoon: "Les options de la publication ne sont pas encore prêtes.",
      noPosts: 'Aucune publication. Tire vers le bas pour actualiser.',
      more: 'plus',
      likedBy: 'Aimé par',
      and: 'et',
      others: 'autres personnes',
      sponsored: 'Sponsorisé',
      savePost: 'Enregistrer la publication',
      unsavePost: 'Retirer des enregistrements',
      sharePost: 'Partager la publication',
      report: 'Signaler',
      cancel: 'Annuler',
      reported: 'Signalement envoyé. Merci.',
      play: 'Lire',
      pause: 'Pause',
      mute: 'Couper le son',
      unmute: 'Activer le son',
      deletePost: 'Supprimer la publication',
      deleteTitle: 'Supprimer la publication ?',
      deleteBody: 'La publication part dans vos archives et quitte votre profil et le fil.',
      deleted: 'Publication déplacée dans les archives.',
      deleteFailed: 'Impossible de supprimer la publication. Réessayez.',
    },
    story: {
      reply: 'Envoyer un message…',
      replySent: 'Réponse envoyée.',
      context: "Contexte de la story",
      coverage: 'Couverture média',
      keyFacts: 'Faits clés',
      sources: 'Sources',
      howItWorks: 'Comment ça marche',
      howTap: 'Touche la gauche ou la droite pour changer de diapositive.',
      howHold: 'Maintiens une diapositive pour la mettre en pause.',
      howTimer: 'Chaque diapositive dure 5 secondes, puis la suivante démarre.',
      howLink: "Une story peut renvoyer à la publication ou à l'article d'origine.",
      tapDetails: 'Touche pour voir les détails',
      shareFailed: 'Impossible de partager cette story.',
      reactionSent: 'Réaction envoyée.',
      paused: 'En pause',
      noStories: "Aucune story pour l'instant. Tire le fil vers le bas pour actualiser.",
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
      signOut: 'Se déconnecter',
      appearance: 'Apparence',
      system: 'Système',
      light: 'Clair',
      dark: 'Sombre',
    },
    editProfile: {
      title: 'Modifier le profil',
      cancel: 'Annuler',
      save: 'Enregistrer',
      saving: 'Enregistrement…',
      failed: "Impossible d'enregistrer le profil. Réessayez.",
      photoFailed: 'Impossible de changer la photo.',
      changePhoto: 'Changer la photo de profil',
      photoUploading: 'Envoi…',
      name: 'Nom',
      namePlaceholder: 'Votre nom',
      bio: 'Bio',
      bioPlaceholder: 'Parlez de vous',
      website: 'Site web',
      websitePlaceholder: 'https://exemple.com',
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
      videoLimit: 'Vidéos : jusqu’à 60 secondes et 60 Mo, MP4, MOV ou WebM.',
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
    soundPicker: {
      hot: 'Populaires',
      forYou: 'Pour toi',
      favorites: 'Favoris',
      recent: 'Récents',
      sound: 'Son',
      volume: 'Volume',
      original: 'Original',
      done: 'Terminé',
      cancel: 'Annuler',
      searchPlaceholder: 'Rechercher de la musique et des artistes',
      post: 'publication',
      posts: 'publications',
      noSounds: 'Aucun son trouvé.',
      noSaved: 'Aucune musique enregistrée.',
      noRecent: 'Aucune musique récente.',
      noMusic: 'Aucune musique trouvée.',
      searchPrompt: 'Écris une chanson ou un artiste à rechercher.',
    },
    editor: {
      autocut: {
        title: 'AutoCut',
        pill: 'AutoCut',
        beat15s: 'Beat 15s',
        fastPunch: 'Punch rapide',
        slowCinematic: 'Cinéma lent',
        original: 'Original',
        reset: 'Revenir à l’original',
        apply: 'Appliquer',
        hint: 'Choisis un préréglage de coupe. Les calques, le texte et le son restent.',
      },
      volume: {
        addedSound: 'Son ajouté',
        originalSound: 'Son original',
        voiceover: 'Voix off',
        ducking: 'Baisser le son sous la voix',
      },
      soundTrim: {
        trim: 'Rogner',
        title: 'Début du son',
        use: 'Utiliser',
        windowHint: 'Choisis où la chanson commence (0:00–0:30).',
      },
      attach: {
        title: 'Ajouter à la vidéo',
        stickers: 'Stickers',
        mention: 'Mention',
        poll: 'Sondage',
        link: 'Lien',
        mentionHint: 'Chercher des personnes',
        mentionEmpty: 'Aucune personne trouvée.',
        pollQuestion: 'Poser une question',
        pollOptionA: 'Option 1',
        pollOptionB: 'Option 2',
        addPoll: 'Ajouter le sondage',
        linkUrl: 'Lien web',
        linkLabel: 'Texte du lien',
        addLink: 'Ajouter le lien',
        add: 'Ajouter',
      },
      rotate: {
        label: 'Pivoter',
        toast: 'Pivoté',
      },
      captions: {
        generate: 'Sous-titres auto',
        generating: 'Génération des sous-titres...',
        error: 'Impossible de générer les sous-titres. Écris-les ci-dessous.',
        empty: 'Aucun sous-titre pour le moment.',
        tooLarge: 'Ce clip est trop lourd pour les sous-titres auto. Utilise un clip de moins de 25 Mo.',
        needVideo: 'Les sous-titres auto ont besoin d’une vidéo.',
        noSpeech: 'Aucune parole trouvée dans ce clip.',
        signIn: 'Reconnecte-toi pour utiliser les sous-titres auto.',
        unconfigured: 'Les sous-titres auto ne sont pas configurés sur le serveur. Écris-les ci-dessous.',
        unavailable: 'Les sous-titres auto ne sont pas disponibles pour le moment. Réessaie plus tard ou écris-les ci-dessous.',
      },
    },
  },
  'Deutsch': {
    login: {
      menuTitle: 'Wähle deine Sprache',
      changeLanguage: 'Sprache ändern',
      username: 'E-Mail-Adresse',
      password: 'Passwort',
      submit: 'Anmelden',
      forgot: 'Passwort vergessen?',
      create: 'Neues Konto erstellen',
      missing: 'Gib E-Mail-Adresse und Passwort ein.',
      wrong: 'E-Mail-Adresse oder Passwort ist falsch.',
      failed: 'Server nicht erreichbar. Versuche es erneut.',
      noProfile: 'Dein Login ist bereit, aber dein Esogram-Profil fehlt. Erstelle ein Profil oder verknüpfe dein altes Konto.',
      notConfigured: 'Die Anmeldung ist in dieser Version noch nicht eingerichtet.',
      linkUsername: 'Alter Benutzername',
      linkAction: 'Altes Konto verknüpfen',
      linkCancel: 'Später',
      linkMissing: 'Gib deinen alten Benutzernamen ein.',
      linkWrong: 'Kein altes Konto mit diesem Benutzernamen.',
      linkAlready: 'Dieses alte Konto ist schon mit einer anderen Anmeldung verknüpft. Melde dich mit der früheren Methode an, oder mit E-Mail und Passwort.',
      twoFactorNotice:
        'Zwei-Faktor-Authentifizierung ist an. Gib den 6-stelligen Code aus deiner App ein, oder einen Ersatzcode.',
      twoFactorPlaceholder: 'Code',
      twoFactorSubmit: 'Code bestätigen',
      twoFactorBack: 'Zurück zur Anmeldung',
      linkEmailMismatch: 'Dieser Benutzername nutzt diese E-Mail-Adresse nicht.',
      linkVerifyNeeded: 'Bestätige zuerst deine E-Mail-Adresse. Danach kannst du dein altes Konto verknüpfen.',
      linkVerifySend: 'Bestätigungslink senden',
      linkVerifyDone: 'Ich habe meine E-Mail bestätigt',
      linkVerifySent: 'Link gesendet. Öffne ihn und tippe dann auf „Ich habe meine E-Mail bestätigt“.',
      noAccount: 'Noch kein Konto?',
      signUp: 'Registrieren',
      show: 'Zeigen',
      hide: 'Verbergen',
      or: 'ODER',
      facebook: 'Mit Facebook anmelden',
      facebookSoon: 'Die Anmeldung mit Facebook ist noch nicht eingerichtet.',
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
      haveAccountLink: 'Du hast ein Konto?',
      logIn: 'Anmelden',
      terms: 'Mit der Registrierung akzeptierst du unsere Bedingungen, die Datenrichtlinie und die Cookie-Richtlinie.',
      invalidUsername: 'Benutzernamen haben 3–30 Buchstaben, Zahlen, Punkte oder Unterstriche.',
      invalidEmail: 'Gib eine gültige E-Mail-Adresse ein.',
      weakPassword: 'Das Passwort braucht mindestens 8 Zeichen.',
      usernameTaken: 'Dieser Benutzername ist schon vergeben.',
      emailTaken: 'Diese E-Mail-Adresse hat schon ein Konto. Melde dich damit an.',
      failed: 'Konto konnte nicht erstellt werden. Versuche es erneut.',
    },
    forgotPassword: {
      title: 'Probleme beim Anmelden?',
      promptEmail: 'Gib deine E-Mail-Adresse ein. Wir senden dir einen Link, um wieder in dein Konto zu kommen.',
      cantReset: 'Passwort lässt sich nicht zurücksetzen?',
      cantResetNotice: 'Wenn du dein Passwort hier nicht zurücksetzen kannst, kontaktiere den Support.',
      submit: 'Anmeldelink senden',
      sent: 'Link gesendet. Öffne die E-Mail und folge dem Link, um ein neues Passwort zu setzen.',
      or: 'ODER',
      facebook: 'ⓕ︎ Mit Facebook anmelden',
      facebookNotice: 'Facebook-Anmeldung ist noch nicht verbunden.',
      identifierPlaceholder: 'E-Mail-Adresse',
      invalidEmail: 'Gib eine gültige E-Mail-Adresse ein.',
      startOver: 'Anderes Konto verwenden',
      failed: 'Server nicht erreichbar. Versuche es erneut.',
      missingIdentifier: 'Gib deine E-Mail-Adresse ein.',
      create: 'Neues Konto erstellen',
      back: 'Zurück zur Anmeldung',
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
      minutesAgo: 'Min.',
      hoursAgo: 'Std.',
      addComment: 'Kommentar hinzufügen…',
      notificationsEmpty: 'Noch keine neue Aktivität.',
      messagesEmpty: 'Direktnachrichten sind noch nicht bereit.',
      shareFailed: 'Dieser Beitrag konnte nicht geteilt werden.',
      optionsSoon: 'Beitragsoptionen sind noch nicht bereit.',
      noPosts: 'Noch keine Beiträge. Zum Aktualisieren nach unten ziehen.',
      more: 'mehr',
      likedBy: 'Gefällt',
      and: 'und',
      others: 'weiteren',
      sponsored: 'Gesponsert',
      savePost: 'Beitrag speichern',
      unsavePost: 'Aus Gespeichert entfernen',
      sharePost: 'Beitrag teilen',
      report: 'Melden',
      cancel: 'Abbrechen',
      reported: 'Meldung gesendet. Danke.',
      play: 'Abspielen',
      pause: 'Pause',
      mute: 'Stumm',
      unmute: 'Ton an',
      deletePost: 'Beitrag löschen',
      deleteTitle: 'Beitrag löschen?',
      deleteBody: 'Der Beitrag wandert in dein Archiv und verschwindet aus deinem Profil und dem Feed.',
      deleted: 'Beitrag ins Archiv verschoben.',
      deleteFailed: 'Der Beitrag konnte nicht gelöscht werden. Versuche es erneut.',
    },
    story: {
      reply: 'Nachricht senden…',
      replySent: 'Antwort gesendet.',
      context: 'Story- und Faktenkontext',
      coverage: 'Medienberichte',
      keyFacts: 'Wichtige Fakten',
      sources: 'Quellen',
      howItWorks: 'So funktioniert es',
      howTap: 'Tippe links oder rechts, um die Folie zu wechseln.',
      howHold: 'Halte eine Folie gedrückt, um sie zu pausieren.',
      howTimer: 'Jede Folie läuft 5 Sekunden, dann startet die nächste.',
      howLink: 'Eine Story kann auf den Beitrag oder Artikel verweisen, aus dem sie kommt.',
      tapDetails: 'Tippen für Details',
      shareFailed: 'Diese Story konnte nicht geteilt werden.',
      reactionSent: 'Reaktion gesendet.',
      paused: 'Pausiert',
      noStories: 'Gerade keine Stories. Ziehe den Feed nach unten, um zu aktualisieren.',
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
      signOut: 'Abmelden',
      appearance: 'Darstellung',
      system: 'System',
      light: 'Hell',
      dark: 'Dunkel',
    },
    editProfile: {
      title: 'Profil bearbeiten',
      cancel: 'Abbrechen',
      save: 'Speichern',
      saving: 'Speichern…',
      failed: 'Das Profil konnte nicht gespeichert werden. Versuche es erneut.',
      photoFailed: 'Das Foto konnte nicht geändert werden.',
      changePhoto: 'Profilfoto ändern',
      photoUploading: 'Wird hochgeladen…',
      name: 'Name',
      namePlaceholder: 'Dein Name',
      bio: 'Bio',
      bioPlaceholder: 'Erzähl etwas über dich',
      website: 'Website',
      websitePlaceholder: 'https://beispiel.de',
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
      videoLimit: 'Videos: bis 60 Sekunden und 60 MB, MP4, MOV oder WebM.',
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
    soundPicker: {
      hot: 'Beliebt',
      forYou: 'Für dich',
      favorites: 'Favoriten',
      recent: 'Aktuell',
      sound: 'Ton',
      volume: 'Lautstärke',
      original: 'Original',
      done: 'Fertig',
      cancel: 'Abbrechen',
      searchPlaceholder: 'Musik und Künstler suchen',
      post: 'Beitrag',
      posts: 'Beiträge',
      noSounds: 'Keine Sounds gefunden.',
      noSaved: 'Noch keine gespeicherte Musik.',
      noRecent: 'Noch keine aktuelle Musik.',
      noMusic: 'Keine Musik gefunden.',
      searchPrompt: 'Tippe einen Song oder Künstler ein, um zu suchen.',
    },
    editor: {
      autocut: {
        title: 'AutoCut',
        pill: 'AutoCut',
        beat15s: 'Beat 15s',
        fastPunch: 'Schneller Punch',
        slowCinematic: 'Langsam filmisch',
        original: 'Original',
        reset: 'Auf Original zurücksetzen',
        apply: 'Anwenden',
        hint: 'Wähle eine Schnittvorlage. Overlays, Text und Ton bleiben erhalten.',
      },
      volume: {
        addedSound: 'Hinzugefügter Ton',
        originalSound: 'Originalton',
        voiceover: 'Voiceover',
        ducking: 'Ton unter Voiceover absenken',
      },
      soundTrim: {
        trim: 'Trimmen',
        title: 'Start des Tons',
        use: 'Verwenden',
        windowHint: 'Wähle, wo der Song startet (0:00–0:30).',
      },
      attach: {
        title: 'Zum Video hinzufügen',
        stickers: 'Sticker',
        mention: 'Erwähnung',
        poll: 'Umfrage',
        link: 'Link',
        mentionHint: 'Personen suchen',
        mentionEmpty: 'Keine Personen gefunden.',
        pollQuestion: 'Stelle eine Frage',
        pollOptionA: 'Option 1',
        pollOptionB: 'Option 2',
        addPoll: 'Umfrage hinzufügen',
        linkUrl: 'Weblink',
        linkLabel: 'Linktext',
        addLink: 'Link hinzufügen',
        add: 'Hinzufügen',
      },
      rotate: {
        label: 'Drehen',
        toast: 'Gedreht',
      },
      captions: {
        generate: 'Auto-Untertitel',
        generating: 'Untertitel werden erstellt...',
        error: 'Untertitel konnten nicht erstellt werden. Schreibe sie unten.',
        empty: 'Noch keine Untertitel.',
        tooLarge: 'Dieser Clip ist zu groß für Auto-Untertitel. Nutze einen Clip unter 25 MB.',
        needVideo: 'Auto-Untertitel brauchen einen Videoclip.',
        noSpeech: 'In diesem Clip wurde keine Sprache gefunden.',
        signIn: 'Melde dich erneut an, um Auto-Untertitel zu nutzen.',
        unconfigured: 'Auto-Untertitel sind auf dem Server nicht eingerichtet. Schreibe sie unten.',
        unavailable: 'Auto-Untertitel sind gerade nicht verfügbar. Versuche es später oder schreibe sie unten.',
      },
    },
  },
};


type StringLeaf = { path: string; value: string };
function collectStringLeaves(value: unknown, prefix = '', out: StringLeaf[] = []): StringLeaf[] {
  if (typeof value === 'string') out.push({ path: prefix, value });
  else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) collectStringLeaves(child, prefix ? prefix + '.' + key : key, out);
  }
  return out;
}
function setStringPath(target: Record<string, unknown>, path: string, value: string) {
  const keys = path.split('.');
  let cursor = target;
  for (const key of keys.slice(0, -1)) {
    if (!cursor[key] || typeof cursor[key] !== 'object') cursor[key] = {};
    cursor = cursor[key] as Record<string, unknown>;
  }
  cursor[keys[keys.length - 1]] = value;
}
function protectStringTokens(value: string) {
  const tokens: string[] = [];
  const text = value.replace(/\{[a-zA-Z0-9_]+\}|%[sd]/g, (token) => {
    const marker = 'ESOGRAMTOKEN' + tokens.length + 'X';
    tokens.push(token);
    return marker;
  });
  return { text, restore: (translated: string) => translated.replace(/ESOGRAMTOKEN(\d+)X/gi, (_match, index) => tokens[Number(index)] ?? _match) };
}
async function loadTranslatedStrings(code: string): Promise<Strings> {
  const base = STRINGS['English(US)']!;
  const leaves = collectStringLeaves(base);
  const output = JSON.parse(JSON.stringify(base)) as Record<string, unknown>;
  const entries = leaves.map((leaf) => ({ ...leaf, protected: protectStringTokens(leaf.value) }));
  for (let offset = 0; offset < entries.length;) {
    const batch: typeof entries = [];
    let chars = 0;
    while (offset < entries.length && batch.length < 40) {
      const entry = entries[offset];
      if (batch.length && chars + entry.protected.text.length > 4500) break;
      batch.push(entry);
      chars += entry.protected.text.length;
      offset += 1;
    }
    const result = await apiRequest<{ translations: string[] }>('/api/translate/batch', {
      method: 'POST',
      body: JSON.stringify({ sourceLanguage: 'en', targetLanguage: code, texts: batch.map((entry) => entry.protected.text) }),
    });
    batch.forEach((entry, index) => setStringPath(output, entry.path, entry.protected.restore(result.translations[index] || entry.value)));
  }
  return output as Strings;
}

// Maps a system locale (e.g. "es-MX", "fr_CA") onto one of the supported languages.
export function detectLanguage(locale: string | null | undefined): Language {
  const code = (locale || '').split(/[-_]/)[0].toLowerCase();
  return LANGUAGES.find((item) => item.code === code) ?? LANGUAGES[0];
}

// The phone's two-letter language code, e.g. "it" for "it-IT". Null when unknown.
function getDeviceLanguageCode(): string | null {
  if (Platform.OS === 'web') {
    const tag = typeof navigator !== 'undefined' ? navigator.language : null;
    return tag ? tag.split(/[-_]/)[0] : null;
  }
  return getLocales()[0]?.languageCode ?? null;
}

const LANGUAGE_STORAGE = {
  getItem: (key: string) => AsyncStorage.getItem(key),
  setItem: (key: string, value: string) => AsyncStorage.setItem(key, value),
};

function languageForCode(code: string): Language {
  return LANGUAGES.find((item) => item.code === code) ?? LANGUAGES[0];
}

type LanguageContextValue = {
  /** The language the app is showing right now. */
  language: Language;
  /** True when the app follows the phone language (no manual choice). */
  followsPhone: boolean;
  /** Manual choice: stored on this device until the user picks Phone default. */
  setLanguage: (language: Language) => void;
  /** Phone default: clears the manual choice and follows the phone language. */
  setPhoneDefault: () => void;
  t: Strings;
};

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [preference, setPreference] = useState<LanguagePreference>({ mode: 'system' });
  const [phoneCode, setPhoneCode] = useState<string | null>(() => phoneLanguageCode(getDeviceLanguageCode()));
  const [dynamicStrings, setDynamicStrings] = useState<Partial<Record<LanguageKey, Strings>>>({});

  const supportedCodes = useMemo(() => LANGUAGES.map((item) => item.code), []);
  const resolved = resolveLanguage(preference, phoneCode, supportedCodes);
  const language = languageForCode(resolved.code);

  useEffect(() => {
    // Old installs stored the display name under esogram.language; loadLanguagePreference migrates it.
    loadLanguagePreference(LANGUAGE_STORAGE, (name) => LANGUAGES.find((item) => item.short === name)?.code ?? null)
      .then(setPreference)
      .catch(() => {});
  }, []);

  // Re-read the phone language when the app comes back to the foreground.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') setPhoneCode(phoneLanguageCode(getDeviceLanguageCode()));
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    let cancelled = false;
    const staticStrings = STRINGS[language.short];
    if (staticStrings) return () => { cancelled = true; };
    const storageKey = 'esogram.ui-strings.' + language.code;
    // Reuse the cached translation before asking the Worker again.
    AsyncStorage.getItem(storageKey).then(async (cached) => {
      if (cancelled) return;
      if (cached) {
        try {
          const parsed = JSON.parse(cached) as Strings;
          setDynamicStrings((current) => ({ ...current, [language.short]: parsed }));
          return;
        } catch { /* Refresh an invalid local cache. */ }
      }
      try {
        const translated = await loadTranslatedStrings(language.code);
        if (cancelled) return;
        setDynamicStrings((current) => ({ ...current, [language.short]: translated }));
        await AsyncStorage.setItem(storageKey, JSON.stringify(translated)).catch(() => {});
      } catch {
      }
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [language]);

  const value = useMemo<LanguageContextValue>(
    () => ({
      language,
      followsPhone: preference.mode === 'system',
      setLanguage: (next: Language) => {
        const manual: LanguagePreference = { mode: 'manual', code: next.code };
        setPreference(manual);
        void saveLanguagePreference(LANGUAGE_STORAGE, manual);
      },
      setPhoneDefault: () => {
        const system: LanguagePreference = { mode: 'system' };
        setPreference(system);
        setPhoneCode(phoneLanguageCode(getDeviceLanguageCode()));
        void saveLanguagePreference(LANGUAGE_STORAGE, system);
      },
      // Static tables take priority; other languages are translated and cached on demand.
      t: STRINGS[language.short] ?? dynamicStrings[language.short] ?? STRINGS['English(US)']!,
    }),
    [language, preference, dynamicStrings]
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
