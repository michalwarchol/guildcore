// Builds the UI into the app, which then runs without any web server.
import { join } from 'node:path';
import { configure, desktopRoot, UI_MODE, vite, webRoot } from './ui.mjs';

await configure();
await vite.build({
  root: webRoot,
  mode: UI_MODE,
  build: { outDir: join(desktopRoot, 'dist/web'), emptyOutDir: true },
});
