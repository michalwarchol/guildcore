import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { appPages } from './app-pages.ts';

export default defineConfig(({ mode }) => {
  // Set by the scripts of apps/desktop, which must not get the landing page.
  const desktop = mode === 'desktop';
  return {
    appType: 'spa',
    plugins: [react(), appPages(desktop)],
    build: {
      // Saves the landing page a request; every current browser preloads modules.
      modulePreload: { polyfill: false },
      rolldownOptions: {
        input: desktop ? ['app.html'] : ['index.html', 'app.html'],
      },
    },
    server: {
      port: 5173,
    },
    test: {
      environment: 'jsdom',
      setupFiles: './src/test/setup.ts',
    },
  };
});
