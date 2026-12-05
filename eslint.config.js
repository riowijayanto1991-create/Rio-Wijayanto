import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*', 'node_modules/**/*', 'archive/**/*']
  },
  firebaseRulesPlugin.configs['flat/recommended']
];
