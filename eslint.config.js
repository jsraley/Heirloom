import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';
import prettier from 'eslint-config-prettier';

// Folder ownership (see CONTRIBUTING.md): each module may import only from
// itself and from src/core. Only src/app wires modules together.
const MODULES = ['sim', 'render', 'species', 'share', 'save', 'ui'];

export default tseslint.config(
  { ignores: ['dist/', 'node_modules/', 'coverage/'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  prettier,
  {
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    files: ['src/core/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: `^(\\.\\./)+(${[...MODULES, 'app'].join('|')})(/|$)`,
              message: 'src/core must not depend on any other module.',
            },
          ],
        },
      ],
    },
  },
  ...MODULES.map((m) => ({
    files: [`src/${m}/**/*.ts`],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: `^(\\.\\./)+(${MODULES.filter((o) => o !== m)
                .concat('app')
                .join('|')})(/|$)`,
              message: `src/${m} may import only from itself and src/core. Wiring modules together belongs in src/app.`,
            },
          ],
        },
      ],
    },
  })),
  {
    files: ['**/*.test.ts'],
    rules: { '@typescript-eslint/no-non-null-assertion': 'off' },
  },
);
