import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';
import { defineConfig, globalIgnores } from 'eslint/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const tsconfigRootDir = path.dirname(fileURLToPath(import.meta.url));
const tsProjects = [
  path.join(tsconfigRootDir, 'tsconfig.app.json'),
  path.join(tsconfigRootDir, 'tsconfig.node.json'),
  path.join(tsconfigRootDir, 'tsconfig.e2e.json'),
];
const frontendFiles = ['**/src/**/*.{ts,tsx}'];
// Playwright tests, dev-server scripts, and tool configs (paths from frontend/).
const frontendToolingFiles = ['tests/**/*.ts', 'scripts/**/*.ts', '*.config.ts'];
const backendFiles = ['**/backend/**/*.ts'];
// The Vercel functions in the repository root's api/ folder (not frontend/src/api).
const functionFiles = ['api/**/*.ts'];

export default defineConfig([
  globalIgnores(['dist', 'node_modules', 'test-results', 'playwright-report', '.vite']),
  {
    files: [frontendFiles],
    extends: [
      js.configs.recommended,
      tseslint.configs.strictTypeChecked,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      parserOptions: {
        project: tsProjects,
        tsconfigRootDir,
      },
      globals: {
        ...globals.browser,
        ...globals.jest,
      },
    },
  },
  {
    files: frontendToolingFiles,
    extends: [js.configs.recommended, tseslint.configs.strictTypeChecked],
    languageOptions: {
      ecmaVersion: 2020,
      parserOptions: {
        project: tsProjects,
        tsconfigRootDir,
      },
      // Node for the tools; browser for code Playwright runs in the page.
      globals: {
        ...globals.node,
        ...globals.browser,
      },
    },
    rules: {
      // Playwright reads fixtures from the first parameter, which must be an
      // object pattern even when a hook needs only workerInfo: ({}, workerInfo).
      'no-empty-pattern': ['error', { allowObjectPatternsAsParameters: true }],
    },
  },
  {
    files: [...backendFiles, ...functionFiles],
    ignores: ['../backend/node_modules/**'],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    languageOptions: {
      ecmaVersion: 2020,
      parserOptions: {
        tsconfigRootDir,
      },
      globals: {
        ...globals.node,
      },
    },
  },
]);
