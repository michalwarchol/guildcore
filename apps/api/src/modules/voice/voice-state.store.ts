import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { REDIS_CLIENT } from '../../redis/redis.constants';
import type { VoiceParticipant } from './voice.dto';

export const VOICE_ROSTERS_KEY = 'voice:rosters';
export const VOICE_ADMISSION_TTL_SECONDS = 24 * 60 * 60;

/** The one voice channel a user was last let into, and by which session. */
export interface VoiceAdmission {
  guildId: string;
  channelId: string;
  sessionId: string;
}

export interface VoiceRoster {
  guildId: string;
  participants: VoiceParticipant[];
}

export function voiceAdmissionKey(userId: string): string {
  return `voice:admission:${userId}`;
}

/**
 * Voice state in Redis. Admissions decide who may be in a room; rosters are a
 * copy of who LiveKit says is there, so listing a guild needs no LiveKit call.
 */
@Injectable()
export class VoiceStateStore {
  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  async admit(userId: string, admission: VoiceAdmission): Promise<void> {
    await this.redis.set(
      voiceAdmissionKey(userId),
      JSON.stringify(admission),
      'EX',
      VOICE_ADMISSION_TTL_SECONDS,
    );
  }

  async admission(userId: string): Promise<VoiceAdmission | null> {
    return parse<VoiceAdmission>(
      await this.redis.get(voiceAdmissionKey(userId)),
    );
  }

  /** Admissions of the given users; users without one are left out. */
  async admissions(
    userIds: readonly string[],
  ): Promise<Map<string, VoiceAdmission>> {
    const found = new Map<string, VoiceAdmission>();
    if (userIds.length === 0) {
      return found;
    }
    const values = await this.redis.mget(userIds.map(voiceAdmissionKey));
    values.forEach((value, index) => {
      const admission = parse<VoiceAdmission>(value);
      if (admission) {
        found.set(userIds[index], admission);
      }
    });
    return found;
  }

  async dropAdmission(userId: string): Promise<void> {
    await this.redis.del(voiceAdmissionKey(userId));
  }

  /** Keeps the admissions of people who are still connected from expiring. */
  async renewAdmissions(userIds: readonly string[]): Promise<void> {
    await Promise.all(
      userIds.map((userId) =>
        this.redis.expire(
          voiceAdmissionKey(userId),
          VOICE_ADMISSION_TTL_SECONDS,
        ),
      ),
    );
  }

  async roster(channelId: string): Promise<VoiceRoster | null> {
    return parse<VoiceRoster>(
      await this.redis.hget(VOICE_ROSTERS_KEY, channelId),
    );
  }

  /** Every channel with someone in it, across all guilds. */
  async rosters(): Promise<Map<string, VoiceRoster>> {
    const stored = await this.redis.hgetall(VOICE_ROSTERS_KEY);
    const rosters = new Map<string, VoiceRoster>();
    for (const [channelId, value] of Object.entries(stored)) {
      const roster = parse<VoiceRoster>(value);
      if (roster) {
        rosters.set(channelId, roster);
      }
    }
    return rosters;
  }

  async saveRoster(channelId: string, roster: VoiceRoster): Promise<void> {
    if (roster.participants.length === 0) {
      await this.redis.hdel(VOICE_ROSTERS_KEY, channelId);
      return;
    }
    await this.redis.hset(VOICE_ROSTERS_KEY, channelId, JSON.stringify(roster));
  }
}

function parse<T>(value: string | null): T | null {
  return value === null ? null : (JSON.parse(value) as T);
}
