import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AccessToken,
  ParticipantInfo_State,
  RoomServiceClient,
  TrackSource,
  WebhookReceiver,
} from 'livekit-server-sdk';

/** Covers the first connection only; LiveKit renews it for a connected client. */
export const VOICE_TOKEN_TTL_SECONDS = 5 * 60;

const ROOM_PREFIX = 'voice:';
const REQUEST_TIMEOUT_SECONDS = 5;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface MediaParticipant {
  userId: string;
  joinedAt: Date;
  /** False while the media connection is still being set up. */
  connected: boolean;
}

export interface VoiceTokenGrant {
  userId: string;
  channelId: string;
  canSpeak: boolean;
}

export interface VoiceWebhook {
  event: string;
  /** Null for rooms that are not Guildcore voice channels. */
  channelId: string | null;
}

export function voiceRoomName(channelId: string): string {
  return `${ROOM_PREFIX}${channelId}`;
}

export function channelIdOfRoom(room: string | undefined): string | null {
  if (!room?.startsWith(ROOM_PREFIX)) {
    return null;
  }
  const channelId = room.slice(ROOM_PREFIX.length);
  return UUID.test(channelId) ? channelId.toLowerCase() : null;
}

/** LiveKit's room API is served over HTTP(S) on the address clients use. */
export function livekitHttpUrl(url: string): string {
  return url.replace(/^ws/i, 'http');
}

/** The only place that talks to LiveKit. Rooms are named `voice:{channelId}`. */
@Injectable()
export class VoiceMediaClient {
  private readonly url: string | undefined;
  private readonly apiKey: string;
  private readonly apiSecret: string;
  private readonly rooms: RoomServiceClient | null;

  constructor(config: ConfigService) {
    this.url = config.get<string>('livekitUrl');
    this.apiKey = config.get<string>('livekitApiKey') ?? '';
    this.apiSecret = config.get<string>('livekitApiSecret') ?? '';
    this.rooms = this.url
      ? new RoomServiceClient(
          livekitHttpUrl(this.url),
          this.apiKey,
          this.apiSecret,
          { requestTimeout: REQUEST_TIMEOUT_SECONDS },
        )
      : null;
  }

  /** The address clients connect to, or null when voice is not set up. */
  publicUrl(): string | null {
    return this.url ?? null;
  }

  /** A token for one room, with the microphone as the only source. */
  async createToken(grant: VoiceTokenGrant): Promise<string> {
    const token = new AccessToken(this.apiKey, this.apiSecret, {
      identity: grant.userId,
      ttl: VOICE_TOKEN_TTL_SECONDS,
    });
    // LiveKit allows whatever a token leaves out, so every permission is set.
    token.addGrant({
      roomJoin: true,
      room: voiceRoomName(grant.channelId),
      canSubscribe: true,
      canPublish: grant.canSpeak,
      canPublishSources: grant.canSpeak ? [TrackSource.MICROPHONE] : [],
      canPublishData: false,
      canUpdateOwnMetadata: false,
    });
    return token.toJwt();
  }

  /** Channels that have an open room, including empty rooms about to close. */
  async activeChannelIds(): Promise<string[]> {
    const rooms = await this.requireRooms().listRooms();
    return rooms
      .map((room) => channelIdOfRoom(room.name))
      .filter((channelId) => channelId !== null);
  }

  async participants(channelId: string): Promise<MediaParticipant[]> {
    const found = await ignoreMissing(
      this.requireRooms().listParticipants(voiceRoomName(channelId)),
    );
    return (found ?? [])
      .filter(
        (participant) =>
          participant.state !== ParticipantInfo_State.DISCONNECTED,
      )
      .map((participant) => ({
        userId: participant.identity,
        joinedAt: new Date(Number(participant.joinedAt) * 1000),
        connected: participant.state === ParticipantInfo_State.ACTIVE,
      }));
  }

  async removeParticipant(channelId: string, userId: string): Promise<void> {
    await ignoreMissing(
      this.requireRooms().removeParticipant(voiceRoomName(channelId), userId),
    );
  }

  async closeRoom(channelId: string): Promise<void> {
    await ignoreMissing(
      this.requireRooms().deleteRoom(voiceRoomName(channelId)),
    );
  }

  /** Throws unless the body was signed by our LiveKit server. */
  async readWebhook(
    body: string,
    authorization: string | undefined,
  ): Promise<VoiceWebhook> {
    if (!this.rooms) {
      throw new Error('Voice is not configured');
    }
    const receiver = new WebhookReceiver(this.apiKey, this.apiSecret);
    const event = await receiver.receive(body, authorization);
    return {
      event: event.event,
      channelId: channelIdOfRoom(event.room?.name),
    };
  }

  private requireRooms(): RoomServiceClient {
    if (!this.rooms) {
      throw new Error('Voice is not configured');
    }
    return this.rooms;
  }
}

/** The room or participant may already be gone, which is what we wanted. */
async function ignoreMissing<T>(action: Promise<T>): Promise<T | null> {
  try {
    return await action;
  } catch (error) {
    if (
      error instanceof Error &&
      'code' in error &&
      error.code === 'not_found'
    ) {
      return null;
    }
    throw error;
  }
}
