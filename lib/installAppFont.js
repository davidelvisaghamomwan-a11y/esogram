/**
 * Install the TikTok Sans defaults before Expo Router loads any screen.
 * The wrapper keeps explicit fonts and falls back to the system sans font for
 * scripts outside Latin, Greek and Cyrillic.
 */
const ReactNative = require('react-native');
const { AppText, AppInput, textFromChildren, withDefaultFont } = require('./appFont');

function textFromProps(name, props) {
  if (name === 'Text') return textFromChildren(props.children);
  return String(props.value ?? props.defaultValue ?? props.placeholder ?? '');
}

function override(name, component) {
  const current = Object.getOwnPropertyDescriptor(ReactNative, name);
  if (!current || current.configurable) {
    Object.defineProperty(ReactNative, name, {
      configurable: true,
      enumerable: true,
      get: () => component,
    });
    return;
  }

  // react-native-web exposes non-configurable ESM getters. Patch the React
  // forwardRef render function in place so web screens get the same defaults.
  const original = ReactNative[name];
  if (original && typeof original.render === 'function' && original.render.__appFontPatched !== true) {
    const render = original.render;
    const patched = function patchedAppFontRender(props, ref) {
      return render.call(
        this,
        {
          ...props,
          style: withDefaultFont(props.style, textFromProps(name, props)),
        },
        ref,
      );
    };
    patched.__appFontPatched = true;
    original.render = patched;
  }
}

override('Text', AppText);
override('TextInput', AppInput);
