import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';
import prettier from 'eslint-config-prettier';

// Folder ownership (see CONTRIBUTING.md): each module may import only from
// itself and from src/core. Only src/app wires modules together.
const MODULES = ['sim', 'render', 'species', 'share', 'save', 'ui'];

// Matches a relative import that reaches a module folder by any route:
// '../render', './../render', '../../render/x', '../../src/render'.
// At least one '../' is required, so a local './species' file never matches.
const reaching = (mods) => `^(\\./)*(\\.\\./)+(\\.\\.?/)*(src/)?(${mods.join('|')})(/|$)`;

export default tseslint.config(
  {
    ignores: [
      'dist/',
      'node_modules/',
      'coverage/',
      'playwright-report/',
      'test-results/',
      '.claude/',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  prettier,
  {
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    files: ['e2e/**/*.ts', 'playwright.config.ts'],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    files: ['src/core/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: reaching([...MODULES, 'app']),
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
              regex: reaching(MODULES.filter((o) => o !== m).concat('app')),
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
