// Runs the app on a Vite server of its own, so UI changes show immediately.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { join } from 'node:path';
import electron from 'electron';
import { configure, desktopRoot, UI_MODE, vite, webRoot } from './ui.mjs';

async function freePort() {
  const server = createServer().listen(0, 'localhost');
  await once(server, 'listening');
  const { port } = server.address();
  server.close();
  await once(server, 'close');
  return port;
}

await configure();
const port = await freePort();
const server = await vite.createServer({
  root: webRoot,
  mode: UI_MODE,
  // Apart from the cache of `pnpm dev:web`, which may run at the same time.
  cacheDir: join(desktopRoot, 'node_modules/.vite'),
  server: {
    host: 'localhost',
    port,
    strictPort: true,
    // The page is not served from Vite's address, so name it.
    ws: { protocol: 'ws', host: 'localhost', clientPort: port },
  },
});
await server.listen();

const app = spawn(electron, [desktopRoot, ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: { ...process.env, GUILDCORE_DEV_SERVER_URL: `http://localhost:${port}` },
});
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => app.kill());
}
const [code] = await once(app, 'exit');
await server.close();
process.exit(code ?? 0);
