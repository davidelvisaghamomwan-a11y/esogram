// The domain uses a client-rendered shell for dynamic routes. Keep Expo's
// existing static export configuration for all other builds.
module.exports = ({ config }) => {
  const iosAppId = process.env.EXPO_PUBLIC_ADMOB_IOS_APP_ID;
  if (iosAppId) {
    // Keep the native UMP app identity aligned with config/ads.ts.
    config = {
      ...config,
      plugins: config.plugins.map(plugin =>
        Array.isArray(plugin) && plugin[0] === 'react-native-google-mobile-ads'
          ? [plugin[0], { ...plugin[1], iosAppId }]
          : plugin
      ),
    };
  }
  return process.env.ESOGRAM_WEB_SPA === '1'
    ? { ...config, web: { ...config.web, output: 'single' } }
    : config;
};
