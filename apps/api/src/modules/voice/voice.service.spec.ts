import {
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Permission } from '../guilds/permissions';
import type { MediaParticipant } from './voice-media.client';
import type { VoiceAdmission, VoiceRoster } from './voice-state.store';
import { VoiceService } from './voice.service';

const JOINED = new Date('2026-01-01T10:00:00.000Z');
const MEMBER =
  Permission.VIEW_CHANNEL | Permission.CONNECT_VOICE | Permission.SPEAK_VOICE;

function person(userId: string, connected = true): MediaParticipant {
  return { userId, joinedAt: JOINED, connected };
}

describe('VoiceService', () => {
  const channel = { id: 'channel-1', guildId: 'guild-1', type: 'voice' };
  let admissions: Map<string, VoiceAdmission>;
  let rosters: Map<string, VoiceRoster>;

  const media = {
    publicUrl: jest.fn(),
    createToken: jest.fn(),
    activeChannelIds: jest.fn(),
    participants: jest.fn(),
    removeParticipant: jest.fn(),
    closeRoom: jest.fn(),
    readWebhook: jest.fn(),
  };
  const state = {
    admit: jest.fn(async (userId: string, admission: VoiceAdmission) => {
      admissions.set(userId, admission);
    }),
    admission: jest.fn(async (userId: string) => admissions.get(userId)),
    admissions: jest.fn(
      async (userIds: string[]) =>
        new Map([...admissions].filter(([id]) => userIds.includes(id))),
    ),
    dropAdmission: jest.fn(async (userId: string) => {
      admissions.delete(userId);
    }),
    renewAdmissions: jest.fn(),
    roster: jest.fn(async (id: string) => rosters.get(id) ?? null),
    rosters: jest.fn(async () => rosters),
    saveRoster: jest.fn(async (id: string, roster: VoiceRoster) => {
      rosters.set(id, roster);
    }),
  };
  const broadcaster = { participantsChanged: jest.fn() };
  const access = {
    findVoiceChannel: jest.fn(),
    requireVoiceChannel: jest.fn(),
  };
  const channels = { onDeleted: jest.fn() };
  const guilds = {
    onMemberRemoved: jest.fn(),
    onDeleted: jest.fn(),
    permissionsFor: jest.fn(),
    membersWith: jest.fn(),
    getForMember: jest.fn(),
  };
  const sessions = { onRevoked: jest.fn(), onRotated: jest.fn() };
  const savedSettings = { inputMode: 'push_to_talk', voiceKey: 'KeyV' };
  const settings = { get: jest.fn() };
  let service: VoiceService;

  beforeEach(() => {
    jest.clearAllMocks();
    admissions = new Map();
    rosters = new Map();
    settings.get.mockResolvedValue(savedSettings);
    media.publicUrl.mockReturnValue('ws://livekit');
    media.createToken.mockResolvedValue('token');
    media.activeChannelIds.mockResolvedValue([]);
    media.participants.mockResolvedValue([]);
    media.removeParticipant.mockResolvedValue(undefined);
    media.closeRoom.mockResolvedValue(undefined);
    access.findVoiceChannel.mockResolvedValue(channel);
    access.requireVoiceChannel.mockResolvedValue(channel);
    guilds.permissionsFor.mockResolvedValue(MEMBER);
    guilds.membersWith.mockImplementation(
      async (_guildId: string, userIds: string[]) => userIds,
    );
    guilds.getForMember.mockResolvedValue({ guild: { ownerId: 'owner' } });
    service = new VoiceService(
      media as never,
      state as never,
      broadcaster as never,
      access as never,
      channels as never,
      guilds as never,
      sessions as never,
      settings as never,
    );
  });

  function admit(userId: string, channelId = channel.id): void {
    admissions.set(userId, {
      guildId: channel.guildId,
      channelId,
      sessionId: `session-of-${userId}`,
    });
  }

  describe('join', () => {
    it('admits the user and returns a token', async () => {
      await expect(
        service.join('user', 'session', channel.id),
      ).resolves.toEqual({
        url: 'ws://livekit',
        token: 'token',
        canSpeak: true,
        settings: savedSettings,
      });
      expect(admissions.get('user')).toEqual({
        guildId: 'guild-1',
        channelId: 'channel-1',
        sessionId: 'session',
      });
    });

    it('lets a member without the speak permission listen', async () => {
      guilds.permissionsFor.mockResolvedValue(
        Permission.VIEW_CHANNEL | Permission.CONNECT_VOICE,
      );
      const joined = await service.join('user', 'session', channel.id);
      expect(joined.canSpeak).toBe(false);
      expect(media.createToken).toHaveBeenCalledWith({
        userId: 'user',
        channelId: channel.id,
        canSpeak: false,
      });
    });

    it('refuses non-members, members who may not connect, and a missing setup', async () => {
      guilds.permissionsFor.mockResolvedValueOnce(null);
      await expect(
        service.join('user', 'session', channel.id),
      ).rejects.toBeInstanceOf(NotFoundException);

      guilds.permissionsFor.mockResolvedValueOnce(Permission.VIEW_CHANNEL);
      await expect(
        service.join('user', 'session', channel.id),
      ).rejects.toBeInstanceOf(ForbiddenException);

      media.publicUrl.mockReturnValue(null);
      await expect(
        service.join('user', 'session', channel.id),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
      expect(admissions.size).toBe(0);
    });
  });

  describe('reconcile', () => {
    it('shows admitted members and removes everyone else', async () => {
      admit('allowed');
      admit('elsewhere', 'channel-2');
      admit('demoted');
      guilds.membersWith.mockResolvedValue(['allowed']);
      media.participants.mockResolvedValue([
        person('allowed'),
        person('elsewhere'),
        person('demoted'),
        person('no-admission'),
      ]);

      await service.reconcile(channel.id);

      expect(guilds.membersWith).toHaveBeenCalledWith(
        'guild-1',
        ['allowed', 'demoted'],
        Permission.VIEW_CHANNEL | Permission.CONNECT_VOICE,
      );
      expect(broadcaster.participantsChanged).toHaveBeenCalledWith({
        guildId: 'guild-1',
        channelId: 'channel-1',
        participants: [{ userId: 'allowed', joinedAt: JOINED.toISOString() }],
      });
      expect(
        media.removeParticipant.mock.calls.map(([, userId]) => userId),
      ).toEqual(['elsewhere', 'demoted', 'no-admission']);
      expect(state.renewAdmissions).toHaveBeenCalledWith(['allowed']);
    });

    it('stays quiet when nothing changed', async () => {
      admit('user');
      media.participants.mockResolvedValue([person('user')]);

      await service.reconcile(channel.id);
      await service.reconcile(channel.id);

      expect(broadcaster.participantsChanged).toHaveBeenCalledTimes(1);
    });

    it('does not show, or remove, someone who is still connecting', async () => {
      admit('user');
      media.participants.mockResolvedValue([person('user', false)]);

      await service.reconcile(channel.id);

      expect(broadcaster.participantsChanged).not.toHaveBeenCalled();
      expect(media.removeParticipant).not.toHaveBeenCalled();
    });

    it('closes the room of a deleted channel and empties its list', async () => {
      access.findVoiceChannel.mockResolvedValue(null);
      rosters.set(channel.id, {
        guildId: 'guild-1',
        participants: [{ userId: 'user', joinedAt: JOINED.toISOString() }],
      });

      await service.reconcile(channel.id);

      expect(media.closeRoom).toHaveBeenCalledWith(channel.id);
      expect(broadcaster.participantsChanged).toHaveBeenCalledWith({
        guildId: 'guild-1',
        channelId: channel.id,
        participants: [],
      });
    });

    it('runs one at a time and shares a single follow-up', async () => {
      const finish: ((people: MediaParticipant[]) => void)[] = [];
      media.participants.mockImplementation(
        () => new Promise((resolve) => finish.push(resolve)),
      );
      const first = service.reconcile(channel.id);
      const second = service.reconcile(channel.id);
      const third = service.reconcile(channel.id);
      expect(third).toBe(second);
      await settle();
      expect(finish).toHaveLength(1);

      finish[0]([]);
      await first;
      await settle();
      expect(finish).toHaveLength(2);
      finish[1]([]);
      await second;
      expect(media.participants).toHaveBeenCalledTimes(2);
    });

    it('recovers after a failed run', async () => {
      media.participants.mockRejectedValueOnce(new Error('down'));
      await expect(service.reconcile(channel.id)).rejects.toThrow('down');
      await expect(service.reconcile(channel.id)).resolves.toBeUndefined();
    });
  });

  it('sweeps rooms known to LiveKit and rooms we still list', async () => {
    media.activeChannelIds.mockResolvedValue(['channel-1']);
    rosters.set('channel-9', { guildId: 'guild-1', participants: [] });

    await service.sweep();

    expect(
      media.participants.mock.calls.map(([channelId]) => channelId),
    ).toEqual(['channel-1', 'channel-9']);
  });

  it('survives a sweep while LiveKit is down', async () => {
    media.activeChannelIds.mockRejectedValue(new Error('down'));
    await expect(service.sweep()).resolves.toBeUndefined();
  });

  describe('disconnect', () => {
    beforeEach(() => {
      guilds.permissionsFor.mockResolvedValue(Permission.MANAGE_GUILD);
    });

    it('withdraws the admission and takes the member out', async () => {
      admit('member');
      media.participants.mockResolvedValue([person('member')]);

      await service.disconnect('moderator', channel.id, 'member');
      await settle();

      expect(admissions.has('member')).toBe(false);
      expect(media.removeParticipant).toHaveBeenCalledWith(
        channel.id,
        'member',
      );
    });

    it('refuses plain members, the owner as a target, and absent members', async () => {
      admit('owner');
      await expect(
        service.disconnect('moderator', channel.id, 'owner'),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        service.disconnect('moderator', channel.id, 'absent'),
      ).rejects.toBeInstanceOf(NotFoundException);

      guilds.permissionsFor.mockResolvedValue(MEMBER);
      admit('member');
      await expect(
        service.disconnect('user', channel.id, 'member'),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(admissions.size).toBe(2);
    });
  });
});

async function settle(): Promise<void> {
  for (let turn = 0; turn < 20; turn += 1) {
    await Promise.resolve();
  }
}
