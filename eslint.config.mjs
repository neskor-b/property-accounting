import js from '@eslint/js';
import ts from '@typescript-eslint/eslint-plugin';
import parser from '@typescript-eslint/parser';
import imports from 'eslint-plugin-import-x';
import { createTypeScriptImportResolver } from 'eslint-import-resolver-typescript';
import hooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

export default [
  {
    ignores: [
      'node_modules/**',
      '.worktrees/**',
      '.vite/**',
      'out/**',
      '.superpowers/**',
      '.superdesign/**',
      'output/**',
    ],
  },
  {
    files: ['**/*.ts', '**/*.tsx', '**/*.mts'],
    languageOptions: { parser, globals: { ...globals.browser, ...globals.node } },
    plugins: { '@typescript-eslint': ts, 'import-x': imports, 'react-hooks': hooks },
    settings: {
      ...imports.configs.typescript.settings,
      'import-x/core-modules': ['electron'],
      'import-x/resolver-next': [createTypeScriptImportResolver()],
    },
    rules: {
      ...js.configs.recommended.rules,
      ...ts.configs['eslint-recommended'].overrides[0].rules,
      ...ts.configs.recommended.rules,
      ...imports.configs.recommended.rules,
      ...imports.configs.typescript.rules,
      ...hooks.configs.recommended.rules,
      // CommonJS default exports legitimately carry these properties; TypeScript checks their types.
      'import-x/no-named-as-default-member': 'off',
    },
  },
];
