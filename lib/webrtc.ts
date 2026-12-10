/**
 * WebRTC bindings for the live screen.
 *
 * `react-native-webrtc` is native only: its module calls
 * `requireNativeComponent` when it loads, which throws on the web bundle even
 * if nobody presses Go live. Metro picks this file for native and
 * `webrtc.web.ts` for the web build, so the browser gets inert stubs and the
 * rest of the app still loads.
 */
export { RTCView, mediaDevices, RTCPeerConnection } from 'react-native-webrtc';
