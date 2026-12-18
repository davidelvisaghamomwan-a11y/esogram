const { withGradleProperties } = require('@expo/config-plugins');

// Both local Expo modules require Android 8. Expo defaults to API 24.
module.exports = config => withGradleProperties(config, config => {
  const key = 'android.minSdkVersion';
  const current = config.modResults.find(item => item.type === 'property' && item.key === key);
  if (!current) config.modResults.push({ type: 'property', key, value: '26' });
  else if (Number(current.value) < 26) current.value = '26';
  return config;
});
