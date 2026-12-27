// Builds the UI into the app, which then runs without any web server.
import { join } from 'node:path';
import { configure, desktopRoot, vite, webRoot } from './ui.mjs';

await configure();
await vite.build({
  root: webRoot,
  build: { outDir: join(desktopRoot, 'dist/web'), emptyOutDir: true },
});
