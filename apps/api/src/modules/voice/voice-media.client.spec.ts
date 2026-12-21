import { ConfigService } from '@nestjs/config';
import { AccessToken } from 'livekit-server-sdk';
import { createHash } from 'node:crypto';
import {
  VOICE_TOKEN_TTL_SECONDS,
  VoiceMediaClient,
  channelIdOfRoom,
  livekitHttpUrl,
} from './voice-media.client';

const CHANNEL_ID = '6f1c2f0e-8f0b-4c0e-9d59-0f3a5b0f7a11';

function client(configured = true): VoiceMediaClient {
  return new VoiceMediaClient(
    new ConfigService(
      configured
        ? {
            livekitUrl: 'ws://localhost:7880',
            livekitApiKey: 'devkey',
            livekitApiSecret: 'secret',
          }
        : {},
    ),
  );
}

function claims(token: string): Record<string, unknown> & {
  video: Record<string, unknown>;
} {
  return JSON.parse(
    Buffer.from(token.split('.')[1], 'base64url').toString('utf8'),
  );
}

async function sign(body: string, secret = 'secret'): Promise<string> {
  const token = new AccessToken('devkey', secret);
  token.sha256 = createHash('sha256').update(body).digest('base64');
  return token.toJwt();
}

describe('VoiceMediaClient', () => {
  it('limits a token to one room and the microphone', async () => {
    const token = claims(
      await client().createToken({
        userId: 'user-1',
        channelId: CHANNEL_ID,
        canSpeak: true,
      }),
    );

    expect(token.sub).toBe('user-1');
    expect(Number(token.exp) - Number(token.nbf)).toBe(VOICE_TOKEN_TTL_SECONDS);
    expect(token.video).toEqual({
      roomJoin: true,
      room: `voice:${CHANNEL_ID}`,
      canSubscribe: true,
      canPublish: true,
      canPublishSources: ['microphone'],
      canPublishData: false,
      canUpdateOwnMetadata: false,
    });
  });

  it('gives a member who may not speak a listen-only token', async () => {
    const token = claims(
      await client().createToken({
        userId: 'user-1',
        channelId: CHANNEL_ID,
        canSpeak: false,
      }),
    );

    expect(token.video).toMatchObject({
      canSubscribe: true,
      canPublish: false,
      canPublishSources: [],
      canPublishData: false,
    });
  });

  it('reads a signed webhook and the channel it is about', async () => {
    const body = JSON.stringify({
      event: 'participant_joined',
      room: { name: `voice:${CHANNEL_ID}` },
    });

    await expect(client().readWebhook(body, await sign(body))).resolves.toEqual(
      { event: 'participant_joined', channelId: CHANNEL_ID },
    );
  });

  it('rejects unsigned, forged and altered webhooks', async () => {
    const body = JSON.stringify({ event: 'participant_joined' });
    const signature = await sign(body);

    await expect(client().readWebhook(body, undefined)).rejects.toThrow();
    await expect(
      client().readWebhook(body, await sign(body, 'someone-elses-secret')),
    ).rejects.toThrow();
    await expect(client().readWebhook(`${body} `, signature)).rejects.toThrow();
    await expect(client(false).readWebhook(body, signature)).rejects.toThrow();
  });

  it('ignores rooms that are not voice channels', () => {
    expect(channelIdOfRoom(`voice:${CHANNEL_ID}`)).toBe(CHANNEL_ID);
    expect(channelIdOfRoom('voice:not-a-uuid')).toBeNull();
    expect(channelIdOfRoom('load-test')).toBeNull();
    expect(channelIdOfRoom(undefined)).toBeNull();
  });

  it('uses the client address over HTTP for the room API', () => {
    expect(livekitHttpUrl('ws://localhost:7880')).toBe('http://localhost:7880');
    expect(livekitHttpUrl('wss://voice.example')).toBe('https://voice.example');
  });

  it('has no address when voice is not set up', () => {
    expect(client(false).publicUrl()).toBeNull();
  });
});
