const {
  AndroidConfig,
  createRunOncePlugin,
  withInfoPlist,
} = require('expo/config-plugins');

const CAMERA_USAGE = 'Allow Esogram to access your camera';
const MICROPHONE_USAGE = 'Allow Esogram to access your microphone';

function withReactNativeWebRTC(config, props = {}) {
  const options = props || {};

  config = withInfoPlist(config, (modConfig) => {
    modConfig.modResults.NSCameraUsageDescription =
      options.cameraPermission ||
      modConfig.modResults.NSCameraUsageDescription ||
      CAMERA_USAGE;
    modConfig.modResults.NSMicrophoneUsageDescription =
      options.microphonePermission ||
      modConfig.modResults.NSMicrophoneUsageDescription ||
      MICROPHONE_USAGE;
    return modConfig;
  });

  // WebRTC requires bitcode disabled for physical-device iOS builds.
  config.ios = config.ios || {};
  config.ios.bitcode = false;

  // Keep the upstream WebRTC Android permission set. This plugin is local so
  // Expo SDK upgrades are not blocked by the upstream package's narrow peer
  // dependency range; the native permission/config behavior remains explicit.
  config = AndroidConfig.Permissions.withPermissions(config, [
    'android.permission.ACCESS_NETWORK_STATE',
    'android.permission.CAMERA',
    'android.permission.INTERNET',
    'android.permission.MODIFY_AUDIO_SETTINGS',
    'android.permission.RECORD_AUDIO',
    'android.permission.SYSTEM_ALERT_WINDOW',
    'android.permission.WAKE_LOCK',
    'android.permission.BLUETOOTH',
  ]);

  return config;
}

module.exports = createRunOncePlugin(
  withReactNativeWebRTC,
  'react-native-webrtc',
  '1.0.0'
);
