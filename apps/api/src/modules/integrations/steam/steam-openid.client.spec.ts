import {
  STEAM_OPENID_ENDPOINT,
  SteamOpenIdClient,
  SteamOpenIdError,
} from './steam-openid.client';

const CALLBACK = 'http://localhost:3000/api/v1/integrations/steam/callback';
const STEAM_ID = '76561198000000001';

function steamResponse(
  overrides: Record<string, string | undefined> = {},
): Record<string, string> {
  const claimed = `https://steamcommunity.com/openid/id/${STEAM_ID}`;
  const query: Record<string, string | undefined> = {
    'openid.ns': 'http://specs.openid.net/auth/2.0',
    'openid.mode': 'id_res',
    'openid.op_endpoint': STEAM_OPENID_ENDPOINT,
    'openid.claimed_id': claimed,
    'openid.identity': claimed,
    'openid.return_to': CALLBACK,
    'openid.response_nonce': '2026-12-20T10:00:00ZabcDEF',
    'openid.assoc_handle': '1234567890',
    'openid.signed':
      'signed,op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle',
    'openid.sig': 'c2lnbmF0dXJl',
    ...overrides,
  };
  return Object.fromEntries(
    Object.entries(query).filter(
      (entry): entry is [string, string] => entry[1] !== undefined,
    ),
  );
}

describe('SteamOpenIdClient', () => {
  const client = new SteamOpenIdClient();
  const fetchMock = jest.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue(
      new Response('ns:http://specs.openid.net/auth/2.0\nis_valid:true\n'),
    );
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  it('builds a checkid_setup URL that lets Steam pick the identity', () => {
    const url = new URL(client.buildAuthUrl(CALLBACK, 'http://localhost:3000'));

    expect(`${url.origin}${url.pathname}`).toBe(STEAM_OPENID_ENDPOINT);
    expect(url.searchParams.get('openid.mode')).toBe('checkid_setup');
    expect(url.searchParams.get('openid.return_to')).toBe(CALLBACK);
    expect(url.searchParams.get('openid.realm')).toBe('http://localhost:3000');
    expect(url.searchParams.get('openid.identity')).toBe(
      'http://specs.openid.net/auth/2.0/identifier_select',
    );
  });

  it('returns the SteamID64 as an exact string after Steam confirms it', async () => {
    const steamId = await client.verify(steamResponse(), CALLBACK);

    expect(steamId).toBe(STEAM_ID);
    expect(typeof steamId).toBe('string');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(STEAM_OPENID_ENDPOINT);
    const body = init.body as URLSearchParams;
    expect(body.get('openid.mode')).toBe('check_authentication');
    expect(body.get('openid.sig')).toBe('c2lnbmF0dXJl');
  });

  it('accepts a return URL with a query string', async () => {
    await expect(
      client.verify(
        steamResponse({ 'openid.return_to': `${CALLBACK}?x=1` }),
        CALLBACK,
      ),
    ).resolves.toBe(STEAM_ID);
  });

  it.each([
    ['a cancelled sign-in', { 'openid.mode': 'cancel' }],
    ['another provider', { 'openid.op_endpoint': 'https://evil.test/openid' }],
    [
      'a claimed id that differs from the identity',
      {
        'openid.identity':
          'https://steamcommunity.com/openid/id/76561198000000002',
      },
    ],
    [
      'a claimed id outside Steam',
      {
        'openid.claimed_id': 'https://evil.test/openid/id/76561198000000001',
        'openid.identity': 'https://evil.test/openid/id/76561198000000001',
      },
    ],
    ['another return URL', { 'openid.return_to': 'https://evil.test/cb' }],
    [
      'a response that does not sign the claimed id',
      {
        'openid.signed':
          'signed,op_endpoint,identity,return_to,response_nonce,assoc_handle',
      },
    ],
    ['an unsigned response', { 'openid.sig': undefined }],
  ])('rejects %s without asking Steam', async (_label, overrides) => {
    await expect(
      client.verify(steamResponse(overrides), CALLBACK),
    ).rejects.toBeInstanceOf(SteamOpenIdError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('ignores repeated parameters instead of trusting either value', async () => {
    const query: Record<string, unknown> = steamResponse();
    query['openid.claimed_id'] = [
      `https://steamcommunity.com/openid/id/${STEAM_ID}`,
      'https://steamcommunity.com/openid/id/76561198000000002',
    ];

    await expect(client.verify(query, CALLBACK)).rejects.toBeInstanceOf(
      SteamOpenIdError,
    );
  });

  it('rejects a response Steam does not confirm', async () => {
    fetchMock.mockResolvedValue(new Response('is_valid:false\n'));

    await expect(client.verify(steamResponse(), CALLBACK)).rejects.toThrow(
      'Steam did not confirm the response',
    );
  });

  it('reports Steam as unavailable when the check fails to complete', async () => {
    fetchMock.mockRejectedValue(new DOMException('timeout', 'TimeoutError'));

    await expect(
      client.verify(steamResponse(), CALLBACK),
    ).rejects.toMatchObject({ reason: 'unavailable' });
  });
});
