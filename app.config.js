// The domain uses a client-rendered shell for dynamic routes. Keep Expo's
// existing static export configuration for all other builds.
// Native SDK CI uses a simulator-only bundle ID to avoid the registered production ID.
module.exports = ({ config }) => {
  let next = process.env.ESOGRAM_WEB_SPA === '1'
    ? { ...config, web: { ...config.web, output: 'single' } }
    : config;

  if (process.env.ESOGRAM_NATIVE_CI === '1') {
    next = { ...next, ios: { ...next.ios, bundleIdentifier: 'com.esogram.app.ci' } };
  }
  return next;
};
