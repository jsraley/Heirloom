/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

// Served from https://<user>.github.io/Heirloom/ on GitHub Pages.
export default defineConfig({
  base: '/Heirloom/',
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    exclude: ['**/node_modules/**', '.claude/**'],
  },
});
