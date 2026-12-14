/**
 * The 56 spec screens, their flow group and their route.
 *
 * This table maps APPSPEC §02 to the file tree. `new` routes were added by this
 * work; `existing` routes were already in the app and are reused, never
 * rebuilt. `scripts/screens.test.mts` checks the count and the paths.
 */

export type FlowGroup =
  | 'Home & Dashboard'
  | 'Social & Community'
  | 'Media & Playback'
  | 'Tracking & Logs'
  | 'Onboarding & Auth'
  | 'Profile & Settings'
  | 'Detail & Sheet'
  | 'Other';

export type ScreenEntry = {
  /** The name in APPSPEC §02. */
  name: string;
  group: FlowGroup;
  /** The expo-router path the screen opens. */
  path: string;
  status: 'existing' | 'new';
};

export const SPEC_SCREENS: ScreenEntry[] = [
  // Home & Dashboard (6)
  { name: 'BrowserPermissionDialogScreen', group: 'Home & Dashboard', path: '/browser/permission', status: 'new' },
  { name: 'CameraPermissionBrowserScreen', group: 'Home & Dashboard', path: '/browser/camera-access', status: 'new' },
  { name: 'HomeScreen', group: 'Home & Dashboard', path: '/home', status: 'existing' },
  { name: 'InAppBrowserScreen', group: 'Home & Dashboard', path: '/browser', status: 'new' },
  { name: 'PlacesFeedScreen', group: 'Home & Dashboard', path: '/explore/place/naples', status: 'existing' },
  { name: 'ProfessionalDashboardScreen', group: 'Home & Dashboard', path: '/creator-studio', status: 'existing' },

  // Social & Community (5)
  { name: 'ConversationScreen', group: 'Social & Community', path: '/direct/t/demo', status: 'existing' },
  { name: 'MetaAIChatScreen', group: 'Social & Community', path: '/direct/ai', status: 'existing' },
  { name: 'PostDetailScreen', group: 'Social & Community', path: '/post/demo', status: 'existing' },
  { name: 'PostEditorScreen', group: 'Social & Community', path: '/create/edit', status: 'existing' },
  { name: 'ReelPostDetailScreen', group: 'Social & Community', path: '/reel/demo', status: 'existing' },

  // Media & Playback (2)
  { name: 'BroadcastChannelScreen', group: 'Media & Playback', path: '/broadcast/demo', status: 'new' },
  { name: 'ReelAudioScreen', group: 'Media & Playback', path: '/audio/demo', status: 'existing' },

  // Tracking & Logs (1)
  { name: 'LoginScreen', group: 'Tracking & Logs', path: '/login', status: 'existing' },

  // Onboarding & Auth (5)
  { name: 'CameraPermissionScreen', group: 'Onboarding & Auth', path: '/permissions/camera', status: 'new' },
  { name: 'GuardianPairingScreen', group: 'Onboarding & Auth', path: '/family/pair', status: 'new' },
  { name: 'PrivacySettingsScreen', group: 'Onboarding & Auth', path: '/settings/privacy', status: 'existing' },
  { name: 'ProfessionalOnboardingScreen', group: 'Onboarding & Auth', path: '/settings/account-type', status: 'existing' },
  { name: 'SplashScreen', group: 'Onboarding & Auth', path: '/', status: 'existing' },

  // Profile & Settings (7)
  { name: 'AISettingsScreen', group: 'Profile & Settings', path: '/ai/settings', status: 'new' },
  { name: 'AutofillSettingsScreen', group: 'Profile & Settings', path: '/pay/autofill-settings', status: 'new' },
  { name: 'EditBioScreen', group: 'Profile & Settings', path: '/profile/edit-bio', status: 'new' },
  { name: 'EditProfileScreen', group: 'Profile & Settings', path: '/edit-profile', status: 'existing' },
  { name: 'FamilyCenterScreen', group: 'Profile & Settings', path: '/family', status: 'new' },
  { name: 'ProfileScreen', group: 'Profile & Settings', path: '/profile/you', status: 'existing' },
  { name: 'SettingsScreen', group: 'Profile & Settings', path: '/settings', status: 'existing' },

  // Detail & Sheet (4)
  { name: 'BottomSheetScreen', group: 'Detail & Sheet', path: '/sheet', status: 'new' },
  { name: 'ConfirmCardDetailsScreen', group: 'Detail & Sheet', path: '/pay/confirm', status: 'new' },
  { name: 'GalleryPickerScreen', group: 'Detail & Sheet', path: '/create/albums', status: 'existing' },
  { name: 'ShareSheetScreen', group: 'Detail & Sheet', path: '/post/demo/share', status: 'existing' },

  // Other (26)
  { name: 'AIStudioScreen', group: 'Other', path: '/studio', status: 'existing' },
  { name: 'ActiveCallScreen', group: 'Other', path: '/direct/t/demo/call/video', status: 'existing' },
  { name: 'AddCardScreen', group: 'Other', path: '/pay/add-card', status: 'new' },
  { name: 'AutofillOfferScreen', group: 'Other', path: '/pay/autofill', status: 'new' },
  { name: 'CallEndedScreen', group: 'Other', path: '/direct/call/ended', status: 'new' },
  { name: 'CameraScreen', group: 'Other', path: '/create/camera', status: 'existing' },
  { name: 'DirectInboxScreen', group: 'Other', path: '/direct/inbox', status: 'existing' },
  { name: 'FriendMapScreen', group: 'Other', path: '/explore/friend-map', status: 'new' },
  { name: 'HorizonWorldsScreen', group: 'Other', path: '/vr/demo', status: 'new' },
  { name: 'IncomingCallScreen', group: 'Other', path: '/direct/call/incoming/demo', status: 'existing' },
  { name: 'LimitedInteractionsScreen', group: 'Other', path: '/account/restricted', status: 'existing' },
  { name: 'LockScreenCameraScreen', group: 'Other', path: '/create/lock-camera', status: 'new' },
  { name: 'BroadcastChannelControlsScreen', group: 'Other', path: '/broadcast/demo/controls', status: 'new' },
  { name: 'NotesScreen', group: 'Other', path: '/direct/notes', status: 'existing' },
  { name: 'StoryViewerScreen', group: 'Other', path: '/story/demo', status: 'existing' },
  { name: 'StoryEditorScreen', group: 'Other', path: '/story/editor', status: 'existing' },
  { name: 'SearchScreen', group: 'Other', path: '/search', status: 'existing' },
  { name: 'ReelsFeedScreen', group: 'Other', path: '/reels', status: 'existing' },
  { name: 'ReelsCameraScreen', group: 'Other', path: '/create/reel', status: 'existing' },
  { name: 'ReelCaptionScreen', group: 'Other', path: '/create/reel/edit', status: 'existing' },
  { name: 'SecurityErrorScreen', group: 'Other', path: '/browser/security-error', status: 'new' },
  { name: 'PageErrorScreen', group: 'Other', path: '/browser/page-error', status: 'new' },
  { name: 'PaymentMethodsScreen', group: 'Other', path: '/pay/methods', status: 'new' },
  { name: 'CheckoutScreen', group: 'Other', path: '/pay/checkout', status: 'new' },
  { name: 'ShippingScreen', group: 'Other', path: '/pay/shipping', status: 'new' },
  { name: 'FanClubScreen', group: 'Other', path: '/subscriptions/demo', status: 'existing' },
];

/** The group names in the order §02 lists them. */
export const FLOW_ORDER: FlowGroup[] = [
  'Home & Dashboard',
  'Social & Community',
  'Media & Playback',
  'Tracking & Logs',
  'Onboarding & Auth',
  'Profile & Settings',
  'Detail & Sheet',
  'Other',
];

/** Every screen in one group, in table order. */
export function screensIn(group: FlowGroup): ScreenEntry[] {
  return SPEC_SCREENS.filter((screen) => screen.group === group);
}
