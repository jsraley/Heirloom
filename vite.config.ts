/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

// Served from https://<user>.github.io/Heirloom/ on GitHub Pages.
export default defineConfig({
  base: '/Heirloom/',
  build: {
    rollupOptions: {
      // The game, plus the preview pages so they can be checked on a phone:
      // /Heirloom/src/render/dev.html and /Heirloom/src/ui/dev.html.
      input: {
        main: 'index.html',
        renderPreview: 'src/render/dev.html',
        uiPreview: 'src/ui/dev.html',
      },
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    exclude: ['**/node_modules/**', '.claude/**'],
  },
});
