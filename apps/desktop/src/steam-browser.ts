import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http';
import type { AddressInfo } from 'node:net';
import { isSteamLogin } from './security-policy.js';

/** As long as the API keeps an attempt. */
const ATTEMPT_TTL_MS = 10 * 60 * 1000;
const HOST = '127.0.0.1';

const PAGE = `<!doctype html>
<html lang="en">
  <meta charset="utf-8">
  <title>Guildcore</title>
  <body style="font-family: system-ui, sans-serif; text-align: center; margin-top: 20vh">
    <h1>You can return to Guildcore</h1>
    <p>This tab is no longer needed.</p>
  </body>
</html>`;

/** What the API needs to start an attempt. */
export type SteamAttempt = {
  codeChallenge: string;
  port: number;
  state: string;
};

export type SteamAnswer =
  | { code: string; codeVerifier: string }
  /** `superseded` when the user started again before finishing. */
  | { outcome: 'cancelled' | 'failed' | 'superseded' };

type Pending = {
  server: Server;
  answer: Promise<SteamAnswer>;
  finish: (answer: SteamAnswer) => void;
};

/**
 * One Steam round trip through the system browser. Steam's answer comes back
 * to a listener that only this machine can reach (RFC 8252, section 7.3), and
 * is worthless without the verifier, which stays in this app.
 */
export class SteamBrowser {
  private pending: Pending | null = null;

  constructor(private readonly openExternal: (url: string) => Promise<void>) {}

  /** Starts listening. An earlier attempt ends. */
  async begin(): Promise<SteamAttempt> {
    this.cancel();
    const codeVerifier = randomBytes(32).toString('base64url');
    const state = randomBytes(32).toString('base64url');

    const { promise: answer, resolve } = Promise.withResolvers<SteamAnswer>();
    const server = createServer((request, response) => {
      const received = readAnswer(request, state);
      respond(response, received !== null);
      if (received) {
        finish(
          'code' in received ? { code: received.code, codeVerifier } : received,
        );
      }
    });
    const timer = setTimeout(
      () => finish({ outcome: 'failed' }),
      ATTEMPT_TTL_MS,
    );
    const finish = (result: SteamAnswer): void => {
      clearTimeout(timer);
      server.close();
      if (this.pending?.server === server) {
        this.pending = null;
      }
      resolve(result);
    };
    this.pending = { server, answer, finish };

    server.listen(0, HOST);
    await once(server, 'listening');
    return {
      codeChallenge: createHash('sha256')
        .update(codeVerifier)
        .digest('base64url'),
      port: (server.address() as AddressInfo).port,
      state,
    };
  }

  /** Opens Steam's page for the attempt that `begin` started. */
  async open(url: string): Promise<SteamAnswer> {
    const { pending } = this;
    if (!pending) {
      return { outcome: 'superseded' };
    }
    if (!isSteamLogin(url)) {
      pending.finish({ outcome: 'failed' });
      throw new Error('Not a Steam sign-in address');
    }
    try {
      await this.openExternal(url);
    } catch (error) {
      pending.finish({ outcome: 'failed' });
      throw error;
    }
    return pending.answer;
  }

  cancel(): void {
    this.pending?.finish({ outcome: 'superseded' });
  }
}

function readAnswer(
  { method, url }: IncomingMessage,
  state: string,
): { code: string } | { outcome: 'cancelled' | 'failed' } | null {
  const { pathname, searchParams } = new URL(url ?? '/', `http://${HOST}`);
  if (
    method !== 'GET' ||
    pathname !== '/steam' ||
    searchParams.get('state') !== state
  ) {
    return null;
  }
  const code = searchParams.get('code');
  if (code) {
    return { code };
  }
  return {
    outcome:
      searchParams.get('outcome') === 'cancelled' ? 'cancelled' : 'failed',
  };
}

function respond(response: ServerResponse, accepted: boolean): void {
  response.writeHead(accepted ? 200 : 404, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    Connection: 'close',
  });
  response.end(accepted ? PAGE : undefined);
}
