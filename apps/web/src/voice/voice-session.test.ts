import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Session from './voice-session';

type Handler = (...args: never[]) => void;

const sdk = vi.hoisted(() => {
  class FakeParticipant {
    isSpeaking = false;
    isMicrophoneEnabled = false;
    trackPublications = new Map<string, unknown>();
    identity: string;
    joinedAt: Date;
    constructor(identity: string, second: number) {
      this.identity = identity;
      this.joinedAt = new Date(second * 1000);
    }
    setMicrophoneEnabled = vi.fn(async (enabled: boolean) => {
      this.isMicrophoneEnabled = enabled;
    });
  }

  class FakeRoom {
    static all: FakeRoom[] = [];
    static microphoneError: Error | null = null;
    handlers = new Map<string, ((...args: unknown[]) => void)[]>();
    localParticipant = new FakeParticipant('me', 2);
    remoteParticipants = new Map<string, FakeParticipant>();
    canPlaybackAudio = true;
    connect = vi.fn(async () => undefined);
    disconnect = vi.fn(async () => undefined);
    startAudio = vi.fn(async () => undefined);
    constructor() {
      FakeRoom.all.push(this);
      if (FakeRoom.microphoneError) {
        this.localParticipant.setMicrophoneEnabled.mockRejectedValue(
          FakeRoom.microphoneError,
        );
      }
    }
    on(event: string, handler: (...args: unknown[]) => void): this {
      this.handlers.set(event, [...(this.handlers.get(event) ?? []), handler]);
      return this;
    }
    removeAllListeners(): void {
      this.handlers.clear();
    }
  }

  return {
    FakeParticipant,
    FakeRoom,
    module: {
      Room: FakeRoom,
      RoomEvent: new Proxy({}, { get: (_target, name) => name }),
      AudioPresets: { speech: {} },
      Track: { Kind: { Audio: 'audio' } },
      DisconnectReason: {
        DUPLICATE_IDENTITY: 2,
        PARTICIPANT_REMOVED: 4,
        ROOM_DELETED: 5,
      },
    },
  };
});

vi.mock('livekit-client', () => sdk.module);

const raid = { guildId: 'g', channelId: 'raid', channelName: 'Raid' };
const lobby = { guildId: 'g', channelId: 'lobby', channelName: 'Lobby' };

function access(canSpeak = true) {
  return vi.fn(async () => ({ url: 'ws://voice', token: 'token', canSpeak }));
}

function fire(
  room: InstanceType<typeof sdk.FakeRoom>,
  event: string,
  ...args: unknown[]
) {
  for (const handler of room.handlers.get(event) ?? []) {
    (handler as Handler)(...(args as never[]));
  }
}

function audioTrack() {
  const element = document.createElement('audio');
  return { kind: 'audio', attach: () => element, detach: () => [element] };
}

describe('voice session', () => {
  let voice: typeof Session;

  beforeEach(async () => {
    sdk.FakeRoom.all = [];
    sdk.FakeRoom.microphoneError = null;
    document.body.replaceChildren();
    // The session is module state: every test starts with a new one.
    vi.resetModules();
    voice = await import('./voice-session');
  });

  function lastRoom() {
    const room = sdk.FakeRoom.all.at(-1);
    if (!room) {
      throw new Error('No room was created');
    }
    return room;
  }

  it('connects and turns the microphone on', async () => {
    await voice.joinVoice(raid, access());

    const room = lastRoom();
    expect(room.connect).toHaveBeenCalledWith('ws://voice', 'token');
    expect(room.localParticipant.setMicrophoneEnabled).toHaveBeenCalledWith(
      true,
    );
    expect(voice.getVoiceSession()).toMatchObject({
      status: 'connected',
      call: raid,
      muted: false,
      people: [{ userId: 'me', muted: false, speaking: false }],
    });
  });

  it('does nothing when already in that channel', async () => {
    await voice.joinVoice(raid, access());
    const again = access();
    await voice.joinVoice(raid, again);
    expect(again).not.toHaveBeenCalled();
    expect(sdk.FakeRoom.all).toHaveLength(1);
  });

  it('leaves the current channel when joining another', async () => {
    await voice.joinVoice(raid, access());
    const first = lastRoom();
    await voice.joinVoice(lobby, access());
    expect(first.disconnect).toHaveBeenCalled();
    expect(voice.getVoiceSession().call).toEqual(lobby);
  });

  it('drops a join that was overtaken before its token arrived', async () => {
    let release: (value: Session.VoiceAccess) => void = () => undefined;
    const slow = voice.joinVoice(
      raid,
      () => new Promise((resolve) => (release = resolve)),
    );
    await voice.joinVoice(lobby, access());
    release({ url: 'ws://voice', token: 'late', canSpeak: true });
    await slow;

    expect(sdk.FakeRoom.all).toHaveLength(1);
    expect(voice.getVoiceSession()).toMatchObject({
      status: 'connected',
      call: lobby,
    });
  });

  it('stays out when the user leaves while connecting', async () => {
    let release: (value: Session.VoiceAccess) => void = () => undefined;
    const joining = voice.joinVoice(
      raid,
      () => new Promise((resolve) => (release = resolve)),
    );
    voice.leaveVoice();
    release({ url: 'ws://voice', token: 'late', canSpeak: true });
    await joining;
    expect(sdk.FakeRoom.all).toHaveLength(0);
    expect(voice.getVoiceSession().status).toBe('idle');
  });

  it('explains a refused join', async () => {
    await voice.joinVoice(
      raid,
      () => Promise.reject(new Error('403')),
      () => 'You cannot join this voice channel.',
    );
    expect(voice.getVoiceSession()).toMatchObject({
      status: 'idle',
      call: null,
      notice: 'You cannot join this voice channel.',
    });
  });

  it('keeps a user without a microphone in the call as a listener', async () => {
    const blocked = new Error('denied');
    blocked.name = 'NotAllowedError';
    sdk.FakeRoom.microphoneError = blocked;

    await voice.joinVoice(raid, access());

    expect(voice.getVoiceSession()).toMatchObject({
      status: 'connected',
      muted: true,
      notice: voice.VOICE_NOTICES.microphoneBlocked,
    });
  });

  it('never opens the microphone where the user may only listen', async () => {
    await voice.joinVoice(raid, access(false));
    await voice.toggleMute();
    await voice.toggleMute();
    expect(
      lastRoom().localParticipant.setMicrophoneEnabled,
    ).not.toHaveBeenCalled();
  });

  it('silences both ways when deafened and restores the microphone', async () => {
    await voice.joinVoice(raid, access());
    const room = lastRoom();
    const setEnabled = vi.fn();
    const other = new sdk.FakeParticipant('other', 1);
    other.trackPublications.set('t', { setEnabled });
    room.remoteParticipants.set('other', other);

    await voice.toggleDeafen();
    expect(setEnabled).toHaveBeenLastCalledWith(false);
    expect(room.localParticipant.isMicrophoneEnabled).toBe(false);
    expect(voice.getVoiceSession()).toMatchObject({
      deafened: true,
      muted: true,
    });

    await voice.toggleDeafen();
    expect(setEnabled).toHaveBeenLastCalledWith(true);
    expect(room.localParticipant.isMicrophoneEnabled).toBe(true);
  });

  it('stays muted after undeafening when the user had muted', async () => {
    await voice.joinVoice(raid, access());
    await voice.toggleMute();
    await voice.toggleDeafen();
    await voice.toggleDeafen();
    expect(voice.getVoiceSession()).toMatchObject({
      deafened: false,
      muted: true,
    });
  });

  it('ends deafening when the user unmutes', async () => {
    await voice.joinVoice(raid, access());
    await voice.toggleDeafen();
    await voice.toggleMute();
    expect(voice.getVoiceSession()).toMatchObject({
      deafened: false,
      muted: false,
    });
  });

  it('keeps someone who joins later silent while deafened', async () => {
    await voice.joinVoice(raid, access());
    await voice.toggleDeafen();
    const room = lastRoom();
    const setEnabled = vi.fn();
    const other = new sdk.FakeParticipant('other', 3);
    other.trackPublications.set('t', { setEnabled });
    room.remoteParticipants.set('other', other);
    fire(room, 'TrackSubscribed', audioTrack());
    expect(setEnabled).toHaveBeenLastCalledWith(false);
  });

  it('plays other people and cleans up on leaving', async () => {
    await voice.joinVoice(raid, access());
    const room = lastRoom();
    const track = audioTrack();
    const other = new sdk.FakeParticipant('other', 1);
    other.trackPublications.set('t', { track, setEnabled: vi.fn() });
    room.remoteParticipants.set('other', other);
    fire(room, 'TrackSubscribed', track);
    fire(room, 'ParticipantConnected');
    expect(document.querySelectorAll('audio')).toHaveLength(1);
    expect(
      voice.getVoiceSession().people.map((person) => person.userId),
    ).toEqual(['other', 'me']);

    voice.leaveVoice();
    expect(document.querySelectorAll('audio')).toHaveLength(0);
    expect(room.disconnect).toHaveBeenCalled();
    expect(voice.getVoiceSession()).toMatchObject({
      status: 'idle',
      people: [],
    });
  });

  it.each([
    [2, 'elsewhere'],
    [4, 'removed'],
    [5, 'removed'],
    [undefined, 'lost'],
  ] as const)('explains disconnect reason %s', async (reason, notice) => {
    await voice.joinVoice(raid, access());
    fire(lastRoom(), 'Disconnected', reason);
    expect(voice.getVoiceSession()).toMatchObject({
      status: 'idle',
      notice: voice.VOICE_NOTICES[notice],
    });
  });

  it('follows reconnects and blocked sound', async () => {
    await voice.joinVoice(raid, access());
    const room = lastRoom();
    fire(room, 'Reconnecting');
    expect(voice.getVoiceSession().status).toBe('reconnecting');
    fire(room, 'Reconnected');
    expect(voice.getVoiceSession().status).toBe('connected');

    room.canPlaybackAudio = false;
    fire(room, 'AudioPlaybackStatusChanged');
    expect(voice.getVoiceSession().soundBlocked).toBe(true);
    await voice.enableSound();
    expect(room.startAudio).toHaveBeenCalled();
  });
});
