// The domain uses a client-rendered shell for dynamic routes. Keep Expo's
// existing static export configuration for all other builds.
module.exports = ({ config }) => process.env.ESOGRAM_WEB_SPA === '1'
  ? { ...config, web: { ...config.web, output: 'single' } }
  : config;
