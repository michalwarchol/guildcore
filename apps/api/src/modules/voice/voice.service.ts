import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { SessionService } from '../auth/session.service';
import { ChannelAccessService } from '../channels/channel-access.service';
import { ChannelsService } from '../channels/channels.service';
import { GuildsService } from '../guilds/guilds.service';
import {
  Permission,
  canManageMembers,
  hasPermission,
} from '../guilds/permissions';
import { VoiceBroadcaster } from './voice-broadcaster';
import { type MediaParticipant, VoiceMediaClient } from './voice-media.client';
import { VoiceSettingsService } from './voice-settings.service';
import {
  type VoiceAdmission,
  type VoiceRoster,
  VoiceStateStore,
} from './voice-state.store';
import type {
  GuildVoiceResponseDto,
  VoiceJoinResponseDto,
  VoiceParticipant,
} from './voice.dto';

export const VOICE_SWEEP_MS = 60_000;

const JOIN_PERMISSIONS = Permission.VIEW_CHANNEL | Permission.CONNECT_VOICE;

/** LiveKit events after which a room's participants may differ. */
const ROSTER_EVENTS = new Set([
  'participant_joined',
  'participant_left',
  'participant_connection_aborted',
  'room_finished',
]);

/**
 * Decides who may be in a voice channel; LiveKit carries the audio.
 *
 * One rule covers access: a user may be in a room only if their latest
 * admission is for that channel and they may still connect to it. `reconcile`
 * enforces it against LiveKit's own list of participants. Webhooks, access
 * changes and a sweep all end there, so a lost webhook, an old token or a
 * LiveKit outage is corrected by the next run.
 */
@Injectable()
export class VoiceService
  implements OnModuleInit, OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(VoiceService.name);
  private readonly running = new Map<string, Promise<void>>();
  private readonly waiting = new Map<string, Promise<void>>();
  private timer: NodeJS.Timeout | null = null;
  private reachable = true;

  constructor(
    private readonly media: VoiceMediaClient,
    private readonly state: VoiceStateStore,
    private readonly broadcaster: VoiceBroadcaster,
    private readonly access: ChannelAccessService,
    private readonly channels: ChannelsService,
    private readonly guilds: GuildsService,
    private readonly sessions: SessionService,
    private readonly settings: VoiceSettingsService,
  ) {}

  onModuleInit(): void {
    this.guilds.onMemberRemoved((guildId, userId) =>
      this.inBackground('end the call of a removed member', () =>
        this.endCall(userId, (admission) => admission.guildId === guildId),
      ),
    );
    this.guilds.onDeleted((guildId) =>
      this.inBackground('close the rooms of a deleted guild', () =>
        this.closeGuildRooms(guildId),
      ),
    );
    this.channels.onDeleted((channelId) =>
      this.inBackground('close the room of a deleted channel', () =>
        this.reconcile(channelId),
      ),
    );
    this.sessions.onRevoked((userId, sessionIds) =>
      this.inBackground('end the call of a revoked session', () =>
        this.endCall(userId, (admission) =>
          sessionIds.includes(admission.sessionId),
        ),
      ),
    );
    this.sessions.onRotated((userId, fromSessionId, toSessionId) =>
      this.inBackground('follow a rotated session', () =>
        this.moveSession(userId, fromSessionId, toSessionId),
      ),
    );
  }

  onApplicationBootstrap(): void {
    if (this.media.publicUrl() === null) {
      return;
    }
    void this.sweep();
    this.timer = setInterval(() => void this.sweep(), VOICE_SWEEP_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /**
   * Lets the user into a voice channel. They have one voice connection, so a
   * call in another channel, or on another device, ends.
   */
  async join(
    userId: string,
    sessionId: string,
    channelId: string,
  ): Promise<VoiceJoinResponseDto> {
    const channel = await this.access.requireVoiceChannel(channelId);
    const granted = await this.guilds.permissionsFor(userId, channel.guildId);
    if (granted === null) {
      throw new NotFoundException('Channel not found');
    }
    if (!hasPermission(granted, JOIN_PERMISSIONS)) {
      throw new ForbiddenException('Missing permission');
    }
    const url = this.media.publicUrl();
    if (url === null) {
      throw new ServiceUnavailableException('Voice is not available');
    }
    const canSpeak = hasPermission(granted, Permission.SPEAK_VOICE);
    const token = await this.media.createToken({
      userId,
      channelId: channel.id,
      canSpeak,
    });
    const settings = await this.settings.get(userId);
    const previous = await this.state.admission(userId);
    await this.state.admit(userId, {
      guildId: channel.guildId,
      channelId: channel.id,
      sessionId,
    });
    if (previous && previous.channelId !== channel.id) {
      this.inBackground('leave the previous channel', () =>
        this.reconcile(previous.channelId),
      );
    }
    return { url, token, canSpeak, settings };
  }

  /** Who is in each voice channel of the guild. */
  async forGuild(
    userId: string,
    guildId: string,
  ): Promise<GuildVoiceResponseDto> {
    await this.guilds.assertPermission(
      userId,
      guildId,
      Permission.VIEW_CHANNEL,
    );
    const rosters = await this.state.rosters();
    return {
      channels: [...rosters]
        .filter(([, roster]) => roster.guildId === guildId)
        .map(([channelId, roster]) => ({
          channelId,
          participants: roster.participants,
        })),
    };
  }

  /** Same rule as removing a member. The user may join again. */
  async disconnect(
    actorId: string,
    channelId: string,
    targetUserId: string,
  ): Promise<void> {
    const channel = await this.access.requireVoiceChannel(channelId);
    const granted = await this.guilds.permissionsFor(actorId, channel.guildId);
    if (granted === null) {
      throw new NotFoundException('Channel not found');
    }
    if (!canManageMembers(granted)) {
      throw new ForbiddenException('Missing permission');
    }
    const { guild } = await this.guilds.getForMember(actorId, channel.guildId);
    if (guild.ownerId === targetUserId) {
      throw new ForbiddenException('The guild owner cannot be disconnected');
    }
    const ended = await this.endCall(
      targetUserId,
      (admission) => admission.channelId === channel.id,
    );
    if (!ended) {
      throw new NotFoundException('Participant not found');
    }
  }

  async handleWebhook(
    body: string,
    authorization: string | undefined,
  ): Promise<void> {
    const { event, channelId } = await this.media.readWebhook(
      body,
      authorization,
    );
    if (channelId && ROSTER_EVENTS.has(event)) {
      this.inBackground('update a room after a webhook', () =>
        this.reconcile(channelId),
      );
    }
  }

  /** Checks every room that LiveKit has open or that we think has people. */
  async sweep(): Promise<void> {
    try {
      const [active, rosters] = await Promise.all([
        this.media.activeChannelIds(),
        this.state.rosters(),
      ]);
      for (const channelId of new Set([...active, ...rosters.keys()])) {
        await this.reconcile(channelId);
      }
      if (!this.reachable) {
        this.logger.log('Voice rooms are being checked again');
      }
      this.reachable = true;
    } catch (error) {
      // Once per outage: this runs every minute.
      if (this.reachable) {
        this.logger.warn(`Unable to check voice rooms: ${reason(error)}`);
      }
      this.reachable = false;
    }
  }

  /**
   * Makes the room match the access rule and tells the guild if its
   * participants changed. Runs once at a time per channel, so an older list
   * never overwrites a newer one; calls made meanwhile share the next run.
   */
  reconcile(channelId: string): Promise<void> {
    const waiting = this.waiting.get(channelId);
    if (waiting) {
      return waiting;
    }
    const running = this.running.get(channelId);
    if (!running) {
      return this.start(channelId);
    }
    const next = running
      .catch(() => undefined)
      .then(() => {
        this.waiting.delete(channelId);
        return this.start(channelId);
      });
    this.waiting.set(channelId, next);
    return next;
  }

  private start(channelId: string): Promise<void> {
    const run = this.enforce(channelId).finally(() => {
      if (this.running.get(channelId) === run) {
        this.running.delete(channelId);
      }
    });
    this.running.set(channelId, run);
    return run;
  }

  private async enforce(channelId: string): Promise<void> {
    const channel = await this.access.findVoiceChannel(channelId);
    const previous = await this.state.roster(channelId);
    if (!channel) {
      await this.media.closeRoom(channelId);
      if (previous) {
        await this.publish(channelId, {
          guildId: previous.guildId,
          participants: [],
        });
      }
      return;
    }
    const present = await this.media.participants(channelId);
    const allowed = await this.allowedIn(channelId, channel.guildId, present);
    const participants = present
      .filter((one) => one.connected && allowed.has(one.userId))
      .map(toParticipant)
      .sort(byArrival);
    if (!sameParticipants(previous?.participants ?? [], participants)) {
      await this.publish(channelId, {
        guildId: channel.guildId,
        participants,
      });
    }
    await this.state.renewAdmissions([...allowed]);
    for (const { userId } of present) {
      if (!allowed.has(userId)) {
        await this.media.removeParticipant(channelId, userId);
      }
    }
  }

  private async allowedIn(
    channelId: string,
    guildId: string,
    present: readonly MediaParticipant[],
  ): Promise<Set<string>> {
    const admissions = await this.state.admissions(
      present.map((one) => one.userId),
    );
    const admitted = [...admissions]
      .filter(([, admission]) => admission.channelId === channelId)
      .map(([userId]) => userId);
    return new Set(
      await this.guilds.membersWith(guildId, admitted, JOIN_PERMISSIONS),
    );
  }

  private async publish(channelId: string, roster: VoiceRoster): Promise<void> {
    await this.state.saveRoster(channelId, roster);
    this.broadcaster.participantsChanged({ channelId, ...roster });
  }

  /**
   * Withdraws the user's admission if it matches, which also makes any token
   * they still hold useless, and takes them out of the room.
   */
  private async endCall(
    userId: string,
    matches: (admission: VoiceAdmission) => boolean,
  ): Promise<boolean> {
    const admission = await this.state.admission(userId);
    if (!admission || !matches(admission)) {
      return false;
    }
    await this.state.dropAdmission(userId);
    this.inBackground('take a user out of a room', () =>
      this.reconcile(admission.channelId),
    );
    return true;
  }

  private async closeGuildRooms(guildId: string): Promise<void> {
    for (const [channelId, roster] of await this.state.rosters()) {
      if (roster.guildId === guildId) {
        await this.reconcile(channelId);
      }
    }
  }

  private async moveSession(
    userId: string,
    fromSessionId: string,
    toSessionId: string,
  ): Promise<void> {
    const admission = await this.state.admission(userId);
    if (admission?.sessionId === fromSessionId) {
      await this.state.admit(userId, { ...admission, sessionId: toSessionId });
    }
  }

  /**
   * What the caller did must not fail or wait because LiveKit is down; the
   * sweep finishes whatever is left.
   */
  private inBackground(what: string, action: () => Promise<unknown>): void {
    void action().catch((error: unknown) => {
      this.logger.warn(`Unable to ${what}: ${reason(error)}`);
    });
  }
}

function toParticipant(participant: MediaParticipant): VoiceParticipant {
  return {
    userId: participant.userId,
    joinedAt: participant.joinedAt.toISOString(),
  };
}

function byArrival(left: VoiceParticipant, right: VoiceParticipant): number {
  return (
    left.joinedAt.localeCompare(right.joinedAt) ||
    left.userId.localeCompare(right.userId)
  );
}

function sameParticipants(
  left: readonly VoiceParticipant[],
  right: readonly VoiceParticipant[],
): boolean {
  return (
    left.length === right.length &&
    left.every(
      (one, index) =>
        one.userId === right[index].userId &&
        one.joinedAt === right[index].joinedAt,
    )
  );
}

function reason(error: unknown): string {
  return error instanceof Error ? error.message : 'unknown error';
}
