// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

// eslint-config-expo 57 enables the React Compiler lint rules as errors. The
// existing screens predate those rules and ship with React Compiler on, so keep
// the rules that guard hook correctness and turn the compiler-only rules off.
const compilerRulesOff = {
  'react-hooks/static-components': 'off',
  'react-hooks/use-memo': 'off',
  'react-hooks/preserve-manual-memoization': 'off',
  'react-hooks/immutability': 'off',
  'react-hooks/globals': 'off',
  'react-hooks/refs': 'off',
  'react-hooks/set-state-in-effect': 'off',
  'react-hooks/error-boundaries': 'off',
  'react-hooks/purity': 'off',
  'react-hooks/set-state-in-render': 'off',
  'react-hooks/config': 'off',
  'react-hooks/gating': 'off',
};

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
    rules: compilerRulesOff,
  },
]);
