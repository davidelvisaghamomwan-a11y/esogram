/**
 * Web stubs for `lib/webrtc.ts`.
 *
 * Live broadcasting needs the native app; the web build gets a plain View and
 * calls that reject with a readable message instead of a missing-module crash.
 */
import { View } from 'react-native';

export const RTCView: typeof View = View;

const unsupported = () =>
  Promise.reject(new Error('Live video is available in the Esogram app.'));

export const mediaDevices = {
  getUserMedia: unsupported,
  enumerateDevices: async () => [],
};

export const RTCPeerConnection = class {
  constructor() {
    throw new Error('Live video is available in the Esogram app.');
  }
};
