import { Injectable } from '@nestjs/common';

export const STEAM_OPENID_ENDPOINT = 'https://steamcommunity.com/openid/login';
const OPENID_NS = 'http://specs.openid.net/auth/2.0';
const IDENTIFIER_SELECT = 'http://specs.openid.net/auth/2.0/identifier_select';
const CLAIMED_ID = /^https:\/\/steamcommunity\.com\/openid\/id\/(\d{17})$/;
const REQUIRED_SIGNED = [
  'op_endpoint',
  'claimed_id',
  'identity',
  'return_to',
  'response_nonce',
  'assoc_handle',
];
const VERIFY_TIMEOUT_MS = 5_000;

export type OpenIdQuery = Record<string, unknown>;

/** Why a Steam OpenID response was not accepted. */
export class SteamOpenIdError extends Error {
  constructor(
    message: string,
    readonly reason: 'invalid' | 'unavailable' = 'invalid',
  ) {
    super(message);
  }
}

/**
 * Steam website sign-in over OpenID 2.0. It proves who owns a SteamID64 and
 * grants nothing else. Responses are confirmed with Steam directly
 * (check_authentication) rather than by verifying signatures locally.
 */
@Injectable()
export class SteamOpenIdClient {
  buildAuthUrl(returnTo: string, realm: string): string {
    const params = new URLSearchParams({
      'openid.ns': OPENID_NS,
      'openid.mode': 'checkid_setup',
      'openid.return_to': returnTo,
      'openid.realm': realm,
      'openid.identity': IDENTIFIER_SELECT,
      'openid.claimed_id': IDENTIFIER_SELECT,
    });
    return `${STEAM_OPENID_ENDPOINT}?${params.toString()}`;
  }

  /** Returns the proven SteamID64, as a string. */
  async verify(query: OpenIdQuery, expectedReturnTo: string): Promise<string> {
    const params = openIdParams(query);
    if (params.get('openid.mode') !== 'id_res') {
      throw new SteamOpenIdError('Unexpected OpenID mode');
    }
    if (params.get('openid.ns') !== OPENID_NS) {
      throw new SteamOpenIdError('Unexpected OpenID namespace');
    }
    if (params.get('openid.op_endpoint') !== STEAM_OPENID_ENDPOINT) {
      throw new SteamOpenIdError('Unexpected OpenID provider');
    }
    if (!matchesReturnTo(params.get('openid.return_to'), expectedReturnTo)) {
      throw new SteamOpenIdError('Unexpected return URL');
    }
    const claimedId = params.get('openid.claimed_id');
    if (!claimedId || claimedId !== params.get('openid.identity')) {
      throw new SteamOpenIdError('Claimed id does not match identity');
    }
    const steamId = CLAIMED_ID.exec(claimedId)?.[1];
    if (!steamId) {
      throw new SteamOpenIdError('Claimed id is not a Steam account');
    }
    const signed = new Set((params.get('openid.signed') ?? '').split(','));
    if (!REQUIRED_SIGNED.every((field) => signed.has(field))) {
      throw new SteamOpenIdError('Response does not sign the required fields');
    }
    if (!params.get('openid.sig')) {
      throw new SteamOpenIdError('Response is not signed');
    }
    await this.confirmWithSteam(params);
    return steamId;
  }

  private async confirmWithSteam(params: URLSearchParams): Promise<void> {
    const body = new URLSearchParams(params);
    body.set('openid.mode', 'check_authentication');
    let text: string;
    try {
      const response = await fetch(STEAM_OPENID_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
        signal: AbortSignal.timeout(VERIFY_TIMEOUT_MS),
      });
      if (!response.ok) {
        throw new SteamOpenIdError('Steam rejected the check', 'unavailable');
      }
      text = await response.text();
    } catch (error) {
      if (error instanceof SteamOpenIdError) {
        throw error;
      }
      throw new SteamOpenIdError('Steam could not be reached', 'unavailable');
    }
    const fields = new Map(
      text
        .split('\n')
        .map((line) => line.split(':'))
        .filter((parts) => parts.length >= 2)
        .map(([key, ...rest]) => [key.trim(), rest.join(':').trim()]),
    );
    if (fields.get('is_valid') !== 'true') {
      throw new SteamOpenIdError('Steam did not confirm the response');
    }
  }
}

/** Keeps only single-valued `openid.*` parameters. */
function openIdParams(query: OpenIdQuery): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (key.startsWith('openid.') && typeof value === 'string') {
      params.set(key, value);
    }
  }
  return params;
}

function matchesReturnTo(actual: string | null, expected: string): boolean {
  if (!actual) {
    return false;
  }
  try {
    const url = new URL(actual);
    return `${url.origin}${url.pathname}` === expected;
  } catch {
    return false;
  }
}
