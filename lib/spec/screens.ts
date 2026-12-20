/**
 * Every screen in screens.md, its section and its route.
 *
 * This table replaces the old 56-screen list. It follows screens.md heading by
 * heading, in document order, and covers all 19 sections (128 headings). The
 * document names a few screens twice (for example In-App Browser and Camera
 * Settings); each heading stays in the table, and repeated headings point at
 * the same route.
 *
 * `file` is the expo-router file that draws the screen, so the test can prove
 * that every screen has a route. A transparent handler (deep links) points at
 * the module that does the routing, not at a page.
 *
 * `new` routes were added by this work; `existing` routes were already in the
 * app and are reused.
 */

export type SpecSection =
  | 'Messaging & Direct'
  | 'AI & Creative Tools'
  | 'Profile & Account'
  | 'Stories & Notes'
  | 'Shopping & Payments'
  | 'Professional & Creator Tools'
  | 'Settings & Privacy'
  | 'Social & Discovery'
  | 'Browser & Web Tools'
  | 'External Integrations'
  | 'Safety & Family'
  | 'Sharing & Utilities'
  | 'Meta Devices & VR'
  | 'Calling & RTC'
  | 'Instagram "Other" Screens'
  | 'Login & Onboarding'
  | 'Home & Feed'
  | 'Content Creation & Camera'
  | 'Reels & Video';

export type ScreenEntry = {
  /** The heading in screens.md. */
  name: string;
  /** The document section the heading sits in. */
  section: SpecSection;
  /** The expo-router path the screen opens. */
  path: string;
  /** The route file, relative to the project root. */
  file: string;
  status: 'existing' | 'new';
};

export const SPEC_SCREENS: ScreenEntry[] = [
  /* Messaging & Direct (5) */
  { name: 'Direct Inbox (DMs Home)', section: 'Messaging & Direct', path: '/direct/inbox', file: 'app/direct/inbox.tsx', status: 'existing' },
  { name: 'Chat Thread', section: 'Messaging & Direct', path: '/direct/t/demo', file: 'app/direct/t/[threadId]/index.tsx', status: 'existing' },
  { name: 'New Message / Recipient Picker', section: 'Messaging & Direct', path: '/direct/new', file: 'app/direct/new.tsx', status: 'existing' },
  { name: 'Thread Details / Info', section: 'Messaging & Direct', path: '/direct/t/demo/info', file: 'app/direct/t/[threadId]/info.tsx', status: 'existing' },
  { name: 'Meta AI / AI Agent Chat Thread', section: 'Messaging & Direct', path: '/direct/ai', file: 'app/direct/ai.tsx', status: 'existing' },

  /* AI & Creative Tools (5) */
  { name: 'Meta AI Home', section: 'AI & Creative Tools', path: '/ai', file: 'app/ai/index.tsx', status: 'existing' },
  { name: 'Meta AI Chat Thread', section: 'AI & Creative Tools', path: '/direct/ai', file: 'app/direct/ai.tsx', status: 'existing' },
  { name: 'AI Studio', section: 'AI & Creative Tools', path: '/studio', file: 'app/studio/index.tsx', status: 'existing' },
  { name: 'AI Settings (Persona)', section: 'AI & Creative Tools', path: '/ai/settings', file: 'app/ai/settings.tsx', status: 'existing' },
  { name: 'AI Imagine Canvas', section: 'AI & Creative Tools', path: '/ai/imagine', file: 'app/ai/imagine.tsx', status: 'new' },

  /* Profile & Account (6) */
  { name: 'User Profile', section: 'Profile & Account', path: '/profile/demo', file: 'app/profile/[username]/index.tsx', status: 'existing' },
  { name: 'Edit Profile', section: 'Profile & Account', path: '/profile/demo/edit', file: 'app/profile/[username]/edit.tsx', status: 'existing' },
  { name: 'Edit Bio', section: 'Profile & Account', path: '/profile/edit-bio', file: 'app/profile/edit-bio.tsx', status: 'existing' },
  { name: 'Edit Profile Links', section: 'Profile & Account', path: '/profile/demo/links', file: 'app/profile/[username]/links.tsx', status: 'existing' },
  { name: 'Edit Featured / Profile Banners', section: 'Profile & Account', path: '/profile/featured', file: 'app/profile/featured.tsx', status: 'new' },
  { name: "View Another User's Profile (External / Deep Link Entry)", section: 'Profile & Account', path: '/profile/demo', file: 'app/profile/[username]/index.tsx', status: 'existing' },

  /* Stories & Notes (6) */
  { name: 'Stories Viewer', section: 'Stories & Notes', path: '/story/demo', file: 'app/story/[username].tsx', status: 'existing' },
  { name: 'Stories Camera (Story Creation)', section: 'Stories & Notes', path: '/create-flow/camera?mode=story', file: 'app/create-flow/camera.tsx', status: 'existing' },
  { name: 'Camera Settings', section: 'Stories & Notes', path: '/story/settings', file: 'app/story/settings.tsx', status: 'existing' },
  { name: 'Story Editor (Post-Capture)', section: 'Stories & Notes', path: '/create-flow/editor', file: 'app/create-flow/editor.tsx', status: 'existing' },
  { name: 'Stories Archive', section: 'Stories & Notes', path: '/profile/demo/archive/stories', file: 'app/profile/[username]/archive/stories.tsx', status: 'existing' },
  { name: 'Notes (Notes on Profile / Inbox)', section: 'Stories & Notes', path: '/direct/notes', file: 'app/direct/notes/index.tsx', status: 'existing' },

  /* Shopping & Payments (7) */
  { name: 'Add New Card', section: 'Shopping & Payments', path: '/pay/add-card', file: 'app/pay/add-card.tsx', status: 'existing' },
  { name: 'Confirm Card Details', section: 'Shopping & Payments', path: '/pay/confirm', file: 'app/pay/confirm.tsx', status: 'existing' },
  { name: 'Save Info for Next Time (Autofill Prompt)', section: 'Shopping & Payments', path: '/pay/autofill', file: 'app/pay/autofill.tsx', status: 'existing' },
  { name: 'Autofill with Saved Info (Autofill Offer Prompt)', section: 'Shopping & Payments', path: '/pay/autofill', file: 'app/pay/autofill.tsx', status: 'existing' },
  { name: 'Control Your Autofill Settings', section: 'Shopping & Payments', path: '/pay/autofill-settings', file: 'app/pay/autofill-settings.tsx', status: 'existing' },
  { name: 'Checkout WebView', section: 'Shopping & Payments', path: '/pay/checkout', file: 'app/pay/checkout.tsx', status: 'existing' },
  { name: 'Shipping & Fulfillment Selection', section: 'Shopping & Payments', path: '/pay/shipping', file: 'app/pay/shipping.tsx', status: 'existing' },

  /* Professional & Creator Tools (3) */
  { name: 'Professional Dashboard (Entry Point)', section: 'Professional & Creator Tools', path: '/creator-studio', file: 'app/creator-studio.tsx', status: 'existing' },
  { name: 'Professional Onboarding Checklist', section: 'Professional & Creator Tools', path: '/settings/account-type', file: 'app/settings/account-type.tsx', status: 'existing' },
  { name: 'Professional Account Conversion Flow (Multi-Step)', section: 'Professional & Creator Tools', path: '/settings/account-type', file: 'app/settings/account-type.tsx', status: 'existing' },

  /* Settings & Privacy (11) */
  { name: 'Settings Home', section: 'Settings & Privacy', path: '/settings', file: 'app/settings/index.tsx', status: 'existing' },
  { name: 'Privacy Center', section: 'Settings & Privacy', path: '/settings/privacy', file: 'app/settings/privacy.tsx', status: 'existing' },
  { name: 'Content Preferences', section: 'Settings & Privacy', path: '/settings/suggested', file: 'app/settings/suggested.tsx', status: 'existing' },
  { name: 'Muted Accounts', section: 'Settings & Privacy', path: '/settings/muted', file: 'app/settings/muted.tsx', status: 'existing' },
  { name: 'Saved Posts', section: 'Settings & Privacy', path: '/profile/demo/saved', file: 'app/profile/[username]/saved/index.tsx', status: 'existing' },
  { name: 'Your Activity', section: 'Settings & Privacy', path: '/settings/activity', file: 'app/settings/activity/index.tsx', status: 'existing' },
  { name: 'Help Center', section: 'Settings & Privacy', path: '/settings/help', file: 'app/settings/help.tsx', status: 'existing' },
  { name: 'About Instagram', section: 'Settings & Privacy', path: '/settings/about', file: 'app/settings/about.tsx', status: 'existing' },
  { name: 'Accounts Center', section: 'Settings & Privacy', path: '/settings/account-center', file: 'app/settings/account-center/index.tsx', status: 'existing' },
  { name: 'Family Center (Supervision Onboarding)', section: 'Settings & Privacy', path: '/family', file: 'app/family/index.tsx', status: 'existing' },
  { name: 'Camera Settings', section: 'Settings & Privacy', path: '/story/settings', file: 'app/story/settings.tsx', status: 'existing' },

  /* Social & Discovery (10) */
  { name: 'Search', section: 'Social & Discovery', path: '/search', file: 'app/search.tsx', status: 'existing' },
  { name: 'Recent Searches', section: 'Social & Discovery', path: '/search', file: 'app/search.tsx', status: 'existing' },
  { name: 'Popular Search Results', section: 'Social & Discovery', path: '/search/demo', file: 'app/search/[query].tsx', status: 'existing' },
  { name: 'Places Feed', section: 'Social & Discovery', path: '/explore/place/demo', file: 'app/explore/place/[placeId]/index.tsx', status: 'existing' },
  { name: 'Friend Map', section: 'Social & Discovery', path: '/explore/friend-map', file: 'app/explore/friend-map.tsx', status: 'existing' },
  { name: 'Broadcast Channel', section: 'Social & Discovery', path: '/broadcast/demo', file: 'app/broadcast/[channelId]/index.tsx', status: 'existing' },
  { name: 'Broadcast Channel Controls (Manage Channel)', section: 'Social & Discovery', path: '/broadcast/demo/controls', file: 'app/broadcast/[channelId]/controls.tsx', status: 'existing' },
  { name: 'Fan Club (Subscriptions)', section: 'Social & Discovery', path: '/subscriptions/demo', file: 'app/subscriptions/[username].tsx', status: 'existing' },
  { name: 'Follow & Invite Friends', section: 'Social & Discovery', path: '/follow/invite', file: 'app/follow/invite.tsx', status: 'new' },
  { name: 'Invite from Instagram', section: 'Social & Discovery', path: '/invite', file: 'app/invite.tsx', status: 'new' },

  /* Browser & Web Tools (11) */
  { name: 'In-App Browser (Web Viewer)', section: 'Browser & Web Tools', path: '/browser', file: 'app/browser/index.tsx', status: 'existing' },
  { name: 'Security Error Screen', section: 'Browser & Web Tools', path: '/browser/security-error', file: 'app/browser/security-error.tsx', status: 'existing' },
  { name: 'Page Error / Unavailable Screen', section: 'Browser & Web Tools', path: '/browser/page-error', file: 'app/browser/page-error.tsx', status: 'existing' },
  { name: 'Camera & Microphone Permission Request Dialog', section: 'Browser & Web Tools', path: '/browser/permission', file: 'app/browser/permission.tsx', status: 'existing' },
  { name: 'Geolocation Permission Request Dialog', section: 'Browser & Web Tools', path: '/browser/location', file: 'app/browser/location.tsx', status: 'new' },
  { name: 'External App Launch Confirmation Dialog', section: 'Browser & Web Tools', path: '/browser/leaving', file: 'app/browser/leaving.tsx', status: 'new' },
  { name: 'Autofill Prompt — Save Info', section: 'Browser & Web Tools', path: '/pay/autofill', file: 'app/pay/autofill.tsx', status: 'existing' },
  { name: 'Autofill Prompt — Use Saved Info', section: 'Browser & Web Tools', path: '/pay/autofill', file: 'app/pay/autofill.tsx', status: 'existing' },
  { name: 'CVV Confirmation Dialog', section: 'Browser & Web Tools', path: '/pay/confirm', file: 'app/pay/confirm.tsx', status: 'existing' },
  { name: 'Add / Save Payment Card Screen', section: 'Browser & Web Tools', path: '/pay/add-card', file: 'app/pay/add-card.tsx', status: 'existing' },
  { name: 'Camera Permission Explainer Screen (Browser Camera Access)', section: 'Browser & Web Tools', path: '/browser/camera-access', file: 'app/browser/camera-access.tsx', status: 'existing' },

  /* External Integrations (7) */
  { name: 'Spotify Account Connection Screen', section: 'External Integrations', path: '/music/spotify', file: 'app/music/spotify.tsx', status: 'new' },
  { name: 'Spotify Audio Browser', section: 'External Integrations', path: '/music/search', file: 'app/music/search.tsx', status: 'existing' },
  { name: 'Amazon Account Linking Screen', section: 'External Integrations', path: '/pay/amazon', file: 'app/pay/amazon.tsx', status: 'new' },
  { name: 'WhatsApp Redirect Screen', section: 'External Integrations', path: '/redirect/whatsapp', file: 'app/redirect/whatsapp.tsx', status: 'new' },
  { name: 'Shop Pay Checkout Flow', section: 'External Integrations', path: '/pay/checkout', file: 'app/pay/checkout.tsx', status: 'existing' },
  { name: 'Add Payment Card Screen', section: 'External Integrations', path: '/pay/add-card', file: 'app/pay/add-card.tsx', status: 'existing' },
  { name: 'Autofill Saved Info Prompt', section: 'External Integrations', path: '/pay/autofill', file: 'app/pay/autofill.tsx', status: 'existing' },

  /* Safety & Family (6) */
  { name: 'Family Center Dashboard', section: 'Safety & Family', path: '/family', file: 'app/family/index.tsx', status: 'existing' },
  { name: 'Guardian Pairing / Supervision Setup', section: 'Safety & Family', path: '/family/pair', file: 'app/family/pair.tsx', status: 'existing' },
  { name: 'Parental Access Education', section: 'Safety & Family', path: '/family/learn', file: 'app/family/learn.tsx', status: 'new' },
  { name: 'Parent Approval Interstitial', section: 'Safety & Family', path: '/family/approval', file: 'app/family/approval.tsx', status: 'new' },
  { name: 'Limited Interactions Reminder', section: 'Safety & Family', path: '/account/restricted', file: 'app/account/restricted.tsx', status: 'existing' },
  { name: 'Safety Check (Evergreen Safety Check)', section: 'Safety & Family', path: '/settings/safety', file: 'app/settings/safety.tsx', status: 'existing' },

  /* Sharing & Utilities (5) */
  { name: 'Share Sheet (Direct Share)', section: 'Sharing & Utilities', path: '/post/demo/share', file: 'app/post/[postId]/share.tsx', status: 'existing' },
  { name: 'External Link Handler (In-App Browser Redirect)', section: 'Sharing & Utilities', path: '/browser/leaving', file: 'app/browser/leaving.tsx', status: 'existing' },
  { name: 'Media Post Viewer (External Deep Link)', section: 'Sharing & Utilities', path: '/post/demo', file: 'app/post/[postId].tsx', status: 'existing' },
  { name: 'In-App Browser', section: 'Sharing & Utilities', path: '/browser', file: 'app/browser/index.tsx', status: 'existing' },
  { name: 'Meta Pay / Checkout (Payment Methods)', section: 'Sharing & Utilities', path: '/pay/methods', file: 'app/pay/methods.tsx', status: 'existing' },

  /* Meta Devices & VR (4) */
  { name: 'Horizon Worlds Launcher (Loading Transition)', section: 'Meta Devices & VR', path: '/vr/launch', file: 'app/vr/launch.tsx', status: 'new' },
  { name: 'Horizon App Launcher (Loading Transition)', section: 'Meta Devices & VR', path: '/vr/launch', file: 'app/vr/launch.tsx', status: 'existing' },
  { name: 'Horizon Loading Screen', section: 'Meta Devices & VR', path: '/vr/loading', file: 'app/vr/loading.tsx', status: 'new' },
  { name: 'Horizon Web Link Handler (In-App VR Ad / Web Redirect)', section: 'Meta Devices & VR', path: '/vr/launch', file: 'app/vr/launch.tsx', status: 'existing' },

  /* Calling & RTC (4) */
  { name: 'Incoming Call Screen', section: 'Calling & RTC', path: '/direct/call/incoming/demo', file: 'app/direct/call/incoming/[callId].tsx', status: 'existing' },
  { name: 'Active Call Screen', section: 'Calling & RTC', path: '/direct/t/demo/call/video', file: 'app/direct/t/[threadId]/call/video.tsx', status: 'existing' },
  { name: 'Call Ended / Post-Call Screen', section: 'Calling & RTC', path: '/direct/call/ended', file: 'app/direct/call/ended.tsx', status: 'existing' },
  { name: 'Camera Permission Request Screen (Call Context)', section: 'Calling & RTC', path: '/permissions/camera', file: 'app/permissions/camera.tsx', status: 'existing' },

  /* Instagram "Other" Screens (4) */
  { name: 'Bottom Sheet', section: 'Instagram "Other" Screens', path: '/sheet', file: 'app/sheet.tsx', status: 'existing' },
  { name: 'Deep Link Handler (Transparent Routing Screen)', section: 'Instagram "Other" Screens', path: '/', file: 'utils/deepLink.ts', status: 'existing' },
  { name: 'Spotify Web Auth Screen', section: 'Instagram "Other" Screens', path: '/music/spotify', file: 'app/music/spotify.tsx', status: 'existing' },
  { name: 'Third-Party OAuth Authorization Screen', section: 'Instagram "Other" Screens', path: '/music/spotify', file: 'app/music/spotify.tsx', status: 'existing' },

  /* Login & Onboarding (15) */
  { name: 'Splash / App Launch Screen', section: 'Login & Onboarding', path: '/', file: 'app/index.tsx', status: 'existing' },
  { name: 'Welcome / Login Landing Screen', section: 'Login & Onboarding', path: '/login', file: 'app/login.tsx', status: 'existing' },
  { name: 'Log In Screen', section: 'Login & Onboarding', path: '/login', file: 'app/login.tsx', status: 'existing' },
  { name: 'Forgot Password Screen', section: 'Login & Onboarding', path: '/forgot-password', file: 'app/forgot-password.jsx', status: 'existing' },
  { name: 'Reset Link Sent Confirmation Screen', section: 'Login & Onboarding', path: '/forgot-password', file: 'app/forgot-password.jsx', status: 'existing' },
  { name: 'Two-Factor Authentication (2FA) Screen', section: 'Login & Onboarding', path: '/settings/security/2fa', file: 'app/settings/security/2fa.tsx', status: 'existing' },
  { name: 'Create New Account — Phone or Email Entry Screen', section: 'Login & Onboarding', path: '/createaccount', file: 'app/createaccount.jsx', status: 'existing' },
  { name: 'Create New Account — Confirm Code Screen', section: 'Login & Onboarding', path: '/signup', file: 'app/signup.tsx', status: 'existing' },
  { name: 'Create New Account — Name Entry Screen', section: 'Login & Onboarding', path: '/signup', file: 'app/signup.tsx', status: 'existing' },
  { name: 'Create New Account — Password Creation Screen', section: 'Login & Onboarding', path: '/signup', file: 'app/signup.tsx', status: 'existing' },
  { name: 'Create New Account — Birthday Entry Screen', section: 'Login & Onboarding', path: '/signup', file: 'app/signup.tsx', status: 'existing' },
  { name: 'Create New Account — Username Screen', section: 'Login & Onboarding', path: '/signup', file: 'app/signup.tsx', status: 'existing' },
  { name: 'Create New Account — Allow Camera & Microphone Permissions Screen', section: 'Login & Onboarding', path: '/permissions/camera', file: 'app/permissions/camera.tsx', status: 'existing' },
  { name: 'Account Linked Confirmation Screen', section: 'Login & Onboarding', path: '/pay/amazon', file: 'app/pay/amazon.tsx', status: 'existing' },
  { name: 'Account Link Declined Screen', section: 'Login & Onboarding', path: '/pay/amazon', file: 'app/pay/amazon.tsx', status: 'existing' },

  /* Home & Feed (5) */
  { name: 'Main Feed (Home Screen)', section: 'Home & Feed', path: '/home', file: 'app/(tabs)/home.jsx', status: 'existing' },
  { name: 'Stories Viewer', section: 'Home & Feed', path: '/story/demo', file: 'app/story/[username].tsx', status: 'existing' },
  { name: 'Post Detail / Comments Screen', section: 'Home & Feed', path: '/post/demo', file: 'app/post/[postId].tsx', status: 'existing' },
  { name: 'Share Post Sheet (Send / Forward Post)', section: 'Home & Feed', path: '/post/demo/share', file: 'app/post/[postId]/share.tsx', status: 'existing' },
  { name: 'Post Options Bottom Sheet (Three-Dot Menu)', section: 'Home & Feed', path: '/post/demo/options', file: 'app/post/[postId]/options.tsx', status: 'new' },

  /* Content Creation & Camera (6) */
  { name: 'Instagram Camera (Camera Capture Screen)', section: 'Content Creation & Camera', path: '/create/camera', file: 'app/create/camera.tsx', status: 'existing' },
  { name: 'Camera Settings Screen', section: 'Content Creation & Camera', path: '/story/settings', file: 'app/story/settings.tsx', status: 'existing' },
  { name: 'Photo / Video Edit Screen', section: 'Content Creation & Camera', path: '/create/edit', file: 'app/create/edit.tsx', status: 'existing' },
  { name: 'Media Import (Gallery Picker) Screen', section: 'Content Creation & Camera', path: '/create/albums', file: 'app/create/albums.tsx', status: 'existing' },
  { name: 'Lock Screen Camera Media Screen', section: 'Content Creation & Camera', path: '/create/lock-camera', file: 'app/create/lock-camera.tsx', status: 'existing' },
  { name: 'Share / Caption Screen (Post Capture)', section: 'Content Creation & Camera', path: '/create/caption', file: 'app/create/caption.tsx', status: 'existing' },

  /* Reels & Video (8) */
  { name: 'Reels Feed (Clips Viewer)', section: 'Reels & Video', path: '/reels', file: 'app/(tabs)/reels.tsx', status: 'existing' },
  { name: 'Reels Comments Sheet', section: 'Reels & Video', path: '/reel/demo/comments', file: 'app/reel/[reelId]/comments.tsx', status: 'existing' },
  { name: 'Reels Share Sheet', section: 'Reels & Video', path: '/reel/demo/share', file: 'app/reel/[reelId]/share.tsx', status: 'existing' },
  { name: 'Reel Post Detail (Single Reel Page)', section: 'Reels & Video', path: '/reel/demo', file: 'app/reel/[reelId].tsx', status: 'existing' },
  { name: 'Reel Audio Page', section: 'Reels & Video', path: '/reels/audio/demo', file: 'app/reels/audio/[audioId].tsx', status: 'existing' },
  { name: 'Reels Camera (Record New Reel)', section: 'Reels & Video', path: '/create/reel', file: 'app/create/reel.tsx', status: 'existing' },
  { name: 'Reel Post Capture / Editor', section: 'Reels & Video', path: '/create/reel/edit', file: 'app/create/reel/edit.tsx', status: 'existing' },
  { name: 'Reel Caption & Share Screen', section: 'Reels & Video', path: '/create/caption', file: 'app/create/caption.tsx', status: 'existing' },
];

/** The section names in the order screens.md lists them. */
export const FLOW_ORDER: SpecSection[] = [
  'Messaging & Direct',
  'AI & Creative Tools',
  'Profile & Account',
  'Stories & Notes',
  'Shopping & Payments',
  'Professional & Creator Tools',
  'Settings & Privacy',
  'Social & Discovery',
  'Browser & Web Tools',
  'External Integrations',
  'Safety & Family',
  'Sharing & Utilities',
  'Meta Devices & VR',
  'Calling & RTC',
  'Instagram "Other" Screens',
  'Login & Onboarding',
  'Home & Feed',
  'Content Creation & Camera',
  'Reels & Video',
];

/** Every heading in one section, in document order. */
export function screensIn(section: SpecSection): ScreenEntry[] {
  return SPEC_SCREENS.filter((screen) => screen.section === section);
}
