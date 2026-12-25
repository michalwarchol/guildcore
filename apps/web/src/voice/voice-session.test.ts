import { fireEvent } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Choice from './microphone-choice';
import type * as Volume from './participant-volume';
import type * as Session from './voice-session';
import { defaultVoiceSettings as openMic } from './voice-settings';

type Handler = (...args: never[]) => void;

const sdk = vi.hoisted(() => {
  class FakeParticipant {
    isSpeaking = false;
    isMicrophoneEnabled = false;
    trackPublications = new Map<string, unknown>();
    createTracks = vi.fn(() => FakeRoom.openMicrophone());
    publishTrack = vi.fn(async (track: unknown) => {
      this.trackPublications.set('mic', { source: 'microphone', track });
    });
    identity: string;
    joinedAt: Date;
    constructor(identity: string, second: number) {
      this.identity = identity;
      this.joinedAt = new Date(second * 1000);
    }
    unpublishTrack = vi.fn(async (_track: unknown, _stop?: boolean) => {
      this.isMicrophoneEnabled = false;
      this.trackPublications.delete('mic');
    });
    setVolume = vi.fn();
    setMicrophoneEnabled = vi.fn(async (enabled: boolean) => {
      this.isMicrophoneEnabled = enabled;
    });
  }

  class FakeRoom {
    static all: FakeRoom[] = [];
    static microphoneError: Error | null = null;
    static openMicrophone = async () => [
      {
        mute: vi.fn(async () => undefined),
        stop: vi.fn(),
        mediaStreamTrack: { readyState: 'live' },
      },
    ];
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
        this.localParticipant.createTracks.mockRejectedValue(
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
      Track: {
        Kind: { Audio: 'audio' },
        Source: { Microphone: 'microphone' },
      },
      DisconnectReason: {
        DUPLICATE_IDENTITY: 2,
        PARTICIPANT_REMOVED: 4,
        ROOM_DELETED: 5,
      },
    },
  };
});

vi.mock('livekit-client', () => sdk.module);

const playSound = vi.hoisted(() => vi.fn());
vi.mock('./sounds', () => ({ playSound }));

const raid = { guildId: 'g', channelId: 'raid', channelName: 'Raid' };
const lobby = { guildId: 'g', channelId: 'lobby', channelName: 'Lobby' };

const pushToTalk = { inputMode: 'push_to_talk', voiceKey: 'KeyV' } as const;

function access(
  canSpeak = true,
  settings: Session.VoiceAccess['settings'] = openMic,
) {
  return vi.fn(async () => ({
    url: 'ws://voice',
    token: 'token',
    canSpeak,
    settings,
  }));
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
  return { kind: 'audio', attach: () => element, detach: () => [] };
}

describe('voice session', () => {
  let voice: typeof Session;
  let choice: typeof Choice;
  let volume: typeof Volume;

  beforeEach(async () => {
    sdk.FakeRoom.all = [];
    sdk.FakeRoom.microphoneError = null;
    playSound.mockClear();
    document.body.replaceChildren();
    // The session is module state: every test starts with a new one.
    vi.resetModules();
    localStorage.clear();
    voice = await import('./voice-session');
    choice = await import('./microphone-choice');
    volume = await import('./participant-volume');
  });

  // Otherwise the key listener of a call outlives its test.
  afterEach(() => voice.leaveVoice());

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
    release({
      url: 'ws://voice',
      token: 'late',
      canSpeak: true,
      settings: openMic,
    });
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
    release({
      url: 'ws://voice',
      token: 'late',
      canSpeak: true,
      settings: openMic,
    });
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

  it('withdraws the microphone while muted and brings the same one back', async () => {
    await voice.joinVoice(raid, access());
    const { localParticipant } = lastRoom();
    const [track] = await localParticipant.createTracks.mock.results[0].value;

    await voice.toggleMute();
    expect(localParticipant.unpublishTrack).toHaveBeenCalledWith(track, false);
    expect(track.stop).not.toHaveBeenCalled();
    expect(voice.getVoiceSession().people[0].muted).toBe(true);

    await voice.toggleMute();
    expect(localParticipant.createTracks).toHaveBeenCalledTimes(1);
    expect(localParticipant.publishTrack).toHaveBeenCalledTimes(2);
    expect(localParticipant.isMicrophoneEnabled).toBe(true);
  });

  it('releases the microphone when leaving while muted', async () => {
    await voice.joinVoice(raid, access());
    const [track] =
      await lastRoom().localParticipant.createTracks.mock.results[0].value;
    await voice.toggleMute();
    voice.leaveVoice();
    expect(track.stop).toHaveBeenCalled();
  });

  it('tells others who are muted from those who are only silent', async () => {
    await voice.joinVoice(raid, access());
    const room = lastRoom();
    const silent = new sdk.FakeParticipant('silent', 3);
    silent.trackPublications.set('t', { source: 'microphone' });
    room.remoteParticipants.set('silent', silent);
    room.remoteParticipants.set('muted', new sdk.FakeParticipant('muted', 4));
    fire(room, 'TrackMuted');
    expect(voice.getVoiceSession().people).toMatchObject([
      { userId: 'me', muted: false },
      { userId: 'silent', muted: false },
      { userId: 'muted', muted: true },
    ]);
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

  describe('volume of others', () => {
    async function joinWithOther() {
      await voice.joinVoice(raid, access());
      const room = lastRoom();
      const other = new sdk.FakeParticipant('other', 1);
      other.trackPublications.set('t', { setEnabled: vi.fn() });
      room.remoteParticipants.set('other', other);
      fire(room, 'TrackSubscribed', audioTrack());
      return { room, other };
    }

    it('plays someone at the remembered volume', async () => {
      volume.setParticipantVolume('other', 40);
      const { other } = await joinWithOther();
      expect(other.setVolume).toHaveBeenLastCalledWith(0.4);
    });

    it('sets full volume too, as audio elements are reused', async () => {
      const { other } = await joinWithOther();
      expect(other.setVolume).toHaveBeenLastCalledWith(1);
    });

    it('follows changes during the call only', async () => {
      const { other } = await joinWithOther();
      volume.setParticipantVolume('other', 0);
      expect(other.setVolume).toHaveBeenLastCalledWith(0);

      voice.leaveVoice();
      other.setVolume.mockClear();
      volume.setParticipantVolume('other', 50);
      expect(other.setVolume).not.toHaveBeenCalled();
    });

    it('is applied again after a reconnect', async () => {
      volume.setParticipantVolume('other', 40);
      const { room } = await joinWithOther();
      const returned = new sdk.FakeParticipant('other', 1);
      room.remoteParticipants.set('other', returned);
      fire(room, 'Reconnected');
      expect(returned.setVolume).toHaveBeenLastCalledWith(0.4);
    });

    it('is kept through deafening', async () => {
      volume.setParticipantVolume('other', 40);
      const { other } = await joinWithOther();
      await voice.toggleDeafen();
      await voice.toggleDeafen();
      expect(other.setVolume).toHaveBeenLastCalledWith(0.4);
    });
  });

  it('stops playing a track that was withdrawn', async () => {
    await voice.joinVoice(raid, access());
    const track = audioTrack();
    fire(lastRoom(), 'TrackSubscribed', track);
    expect(document.querySelectorAll('audio')).toHaveLength(1);
    fire(lastRoom(), 'TrackUnsubscribed', track);
    expect(document.querySelectorAll('audio')).toHaveLength(0);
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

  describe('sounds', () => {
    type FakeRoom = InstanceType<typeof sdk.FakeRoom>;

    /** The sounds since the last call, once pending changes are announced. */
    async function played(): Promise<string[]> {
      await Promise.resolve();
      const names = playSound.mock.calls.map(([name]) => name as string);
      playSound.mockClear();
      return names;
    }

    function enter(room: FakeRoom, identity: string): void {
      room.remoteParticipants.set(
        identity,
        new sdk.FakeParticipant(identity, 3),
      );
      fire(room, 'ParticipantConnected');
    }

    function exit(room: FakeRoom, identity: string): void {
      room.remoteParticipants.delete(identity);
      fire(room, 'ParticipantDisconnected');
    }

    it('marks joining and hanging up', async () => {
      await voice.joinVoice(raid, access());
      expect(await played()).toEqual(['voice-join']);
      voice.leaveVoice();
      voice.leaveVoice();
      expect(await played()).toEqual(['voice-leave']);
    });

    it('is silent for a join that is refused or cancelled', async () => {
      await voice.joinVoice(raid, () => Promise.reject(new Error('403')));
      const joining = voice.joinVoice(raid, access());
      voice.leaveVoice();
      await joining;
      expect(await played()).toEqual([]);
    });

    it.each(['connected', 'reconnecting'])(
      'marks a call lost while %s once',
      async (status) => {
        await voice.joinVoice(raid, access());
        const room = lastRoom();
        enter(room, 'other');
        await played();
        if (status === 'reconnecting') {
          fire(room, 'Reconnecting');
        }
        exit(room, 'other');
        fire(room, 'Disconnected');
        expect(await played()).toEqual(['voice-leave']);
      },
    );

    it('plays only the join when switching channels', async () => {
      await voice.joinVoice(raid, access());
      await played();
      await voice.joinVoice(lobby, access());
      expect(await played()).toEqual(['voice-join']);
    });

    it('marks others coming and going', async () => {
      await voice.joinVoice(raid, access());
      const room = lastRoom();
      await played();
      enter(room, 'other');
      expect(await played()).toEqual(['voice-join']);
      exit(room, 'other');
      expect(await played()).toEqual(['voice-leave']);
    });

    it('is silent about others while deafened, also afterwards', async () => {
      await voice.joinVoice(raid, access());
      const room = lastRoom();
      await voice.toggleDeafen();
      await played();
      enter(room, 'other');
      expect(await played()).toEqual([]);
      await voice.toggleDeafen();
      fire(room, 'Reconnected');
      expect(await played()).toEqual([]);
    });

    it.each([
      ['nobody', ['ann', 'bob'], []],
      ['someone', ['ann'], ['voice-leave']],
    ])(
      'after a full reconnect, tells that %s left',
      async (_who, returning, expected) => {
        await voice.joinVoice(raid, access());
        const room = lastRoom();
        enter(room, 'ann');
        enter(room, 'bob');
        await played();

        // The order of the SDK: gone, reconnecting, reconnected, new again.
        exit(room, 'ann');
        exit(room, 'bob');
        fire(room, 'Reconnecting');
        expect(await played()).toEqual([]);
        for (const identity of returning) {
          room.remoteParticipants.set(
            identity,
            new sdk.FakeParticipant(identity, 3),
          );
        }
        fire(room, 'Reconnected');
        for (const _identity of returning) {
          fire(room, 'ParticipantConnected');
        }
        expect(await played()).toEqual(expected);
      },
    );
  });

  describe('push-to-talk', () => {
    const press = () => fireEvent.keyDown(document.body, { code: 'KeyV' });
    const release = () => fireEvent.keyUp(document.body, { code: 'KeyV' });

    function isLive() {
      return lastRoom().localParticipant.isMicrophoneEnabled;
    }

    it('joins silently with the microphone ready', async () => {
      await voice.joinVoice(raid, access(true, pushToTalk));
      const { localParticipant } = lastRoom();
      const [track] = await localParticipant.createTracks.mock.results[0].value;
      expect(localParticipant.publishTrack).toHaveBeenCalledWith(track);
      expect(track.mute.mock.invocationCallOrder[0]).toBeLessThan(
        localParticipant.publishTrack.mock.invocationCallOrder[0],
      );
      expect(localParticipant.setMicrophoneEnabled).not.toHaveBeenCalledWith(
        true,
      );
      expect(voice.getVoiceSession().muted).toBe(false);
    });

    it('is live only while the key is held', async () => {
      await voice.joinVoice(raid, access(true, pushToTalk));
      press();
      await vi.waitFor(() => expect(isLive()).toBe(true));
      release();
      await vi.waitFor(() => expect(isLive()).toBe(false));
    });

    it('ends silent when the key is released before the microphone opened', async () => {
      await voice.joinVoice(raid, access(true, pushToTalk));
      const { localParticipant } = lastRoom();
      let open: () => void = () => undefined;
      localParticipant.setMicrophoneEnabled.mockImplementationOnce(
        async (enabled) => {
          await new Promise<void>((resolve) => (open = resolve));
          localParticipant.isMicrophoneEnabled = enabled;
        },
      );
      localParticipant.setMicrophoneEnabled.mockClear();
      press();
      release();
      open();
      await vi.waitFor(() =>
        expect(localParticipant.setMicrophoneEnabled.mock.calls).toEqual([
          [true],
          [false],
        ]),
      );
      expect(isLive()).toBe(false);
    });

    it('stays silent while muted', async () => {
      await voice.joinVoice(raid, access(true, pushToTalk));
      await voice.toggleMute();
      await voice.setTalking(true);
      expect(isLive()).toBe(false);
    });

    it('is not shown as muted between presses, only when muted', async () => {
      await voice.joinVoice(raid, access(true, pushToTalk));
      const me = () => voice.getVoiceSession().people[0];
      expect(isLive()).toBe(false);
      expect(me().muted).toBe(false);
      await voice.toggleMute();
      expect(me().muted).toBe(true);
      await voice.toggleMute();
      expect(isLive()).toBe(false);
      expect(me().muted).toBe(false);
    });

    it('follows settings changed during a call', async () => {
      await voice.joinVoice(raid, access());
      expect(isLive()).toBe(true);
      await voice.applyVoiceSettings({ ...pushToTalk, voiceKey: null });
      expect(isLive()).toBe(false);
      await voice.applyVoiceSettings(pushToTalk);
      press();
      await vi.waitFor(() => expect(isLive()).toBe(true));
      await voice.applyVoiceSettings({ ...pushToTalk, voiceKey: 'KeyB' });
      expect(isLive()).toBe(false);
      await voice.applyVoiceSettings(openMic);
      expect(isLive()).toBe(true);
    });

    it('prefers settings saved while connecting', async () => {
      let admit: (value: Session.VoiceAccess) => void = () => undefined;
      const joining = voice.joinVoice(
        raid,
        () => new Promise((resolve) => (admit = resolve)),
      );
      await voice.applyVoiceSettings(pushToTalk);
      admit({
        url: 'ws://voice',
        token: 'token',
        canSpeak: true,
        settings: openMic,
      });
      await joining;
      expect(voice.getVoiceSession().settings).toEqual(pushToTalk);
      expect(isLive()).toBe(false);
    });

    it('releases a microphone that arrives after the call ended', async () => {
      const track = {
        mute: vi.fn(async () => undefined),
        stop: vi.fn(),
        mediaStreamTrack: { readyState: 'live' },
      };
      let grant: (tracks: (typeof track)[]) => void = () => undefined;
      vi.spyOn(sdk.FakeRoom, 'openMicrophone').mockImplementationOnce(
        () => new Promise((resolve) => (grant = resolve)),
      );
      const joining = voice.joinVoice(raid, access(true, pushToTalk));
      await vi.waitFor(() =>
        expect(sdk.FakeRoom.openMicrophone).toHaveBeenCalled(),
      );
      const { localParticipant } = lastRoom();
      voice.leaveVoice();
      grant([track]);
      await joining;
      expect(track.stop).toHaveBeenCalled();
      expect(localParticipant.publishTrack).not.toHaveBeenCalled();
    });
  });

  describe('silenced for a test', () => {
    const isLive = () => lastRoom().localParticipant.isMicrophoneEnabled;
    const me = () => voice.getVoiceSession().people[0];

    it('is silent but not shown as muted, and live again afterwards', async () => {
      await voice.joinVoice(raid, access());
      const release = await voice.silenceMicrophone();
      expect(isLive()).toBe(false);
      expect(me().muted).toBe(false);
      release();
      await vi.waitFor(() => expect(isLive()).toBe(true));
    });

    it('ignores the push-to-talk key', async () => {
      await voice.joinVoice(raid, access(true, pushToTalk));
      const release = await voice.silenceMicrophone();
      await voice.setTalking(true);
      expect(isLive()).toBe(false);
      await voice.setTalking(false);
      release();
      await voice.setTalking(true);
      expect(isLive()).toBe(true);
    });

    it('leaves a muted user muted', async () => {
      await voice.joinVoice(raid, access());
      await voice.toggleMute();
      const release = await voice.silenceMicrophone();
      expect(me().muted).toBe(true);
      release();
      await vi.waitFor(() => expect(me().muted).toBe(true));
      expect(isLive()).toBe(false);
    });

    it('waits for the last of two', async () => {
      await voice.joinVoice(raid, access());
      const first = await voice.silenceMicrophone();
      const second = await voice.silenceMicrophone();
      first();
      first();
      await voice.applyVoiceSettings(openMic);
      expect(isLive()).toBe(false);
      second();
      await vi.waitFor(() => expect(isLive()).toBe(true));
    });

    it('also holds for a call joined meanwhile', async () => {
      const release = await voice.silenceMicrophone();
      await voice.joinVoice(raid, access());
      expect(
        lastRoom().localParticipant.setMicrophoneEnabled,
      ).not.toHaveBeenCalledWith(true);
      release();
      await vi.waitFor(() => expect(isLive()).toBe(true));
    });
  });

  describe('microphone choice', () => {
    const headset = { deviceId: 'headset', label: 'Headset' };
    const webcam = { deviceId: 'webcam', label: 'Webcam' };

    function opened(): (string | undefined)[] {
      const calls = lastRoom().localParticipant.createTracks.mock
        .calls as unknown as [
        { audio: { deviceId: { ideal?: string; exact?: string } } },
      ][];
      return calls.map(
        ([{ audio }]) => audio.deviceId.exact ?? audio.deviceId.ideal,
      );
    }

    it('joins with the chosen microphone', async () => {
      choice.chooseMicrophone(headset);
      await voice.joinVoice(raid, access());
      expect(opened()).toEqual(['headset']);
    });

    it('switches during a call and lets go of the old one', async () => {
      await voice.joinVoice(raid, access());
      const { localParticipant } = lastRoom();
      const [old] = await localParticipant.createTracks.mock.results[0].value;
      choice.chooseMicrophone(headset);
      await vi.waitFor(() => expect(opened()).toEqual(['default', 'headset']));
      await vi.waitFor(() =>
        expect(localParticipant.isMicrophoneEnabled).toBe(true),
      );
      expect(old.stop).toHaveBeenCalled();
    });

    it('has the new one ready, and silent, between push-to-talk presses', async () => {
      await voice.joinVoice(raid, access(true, pushToTalk));
      const { localParticipant } = lastRoom();
      choice.chooseMicrophone(headset);
      await vi.waitFor(() =>
        expect(localParticipant.publishTrack).toHaveBeenCalledTimes(2),
      );
      expect(opened()).toEqual(['default', 'headset']);
      expect(localParticipant.setMicrophoneEnabled).not.toHaveBeenCalledWith(
        true,
      );
    });

    it('opens the new one only on unmuting when muted', async () => {
      await voice.joinVoice(raid, access());
      const { localParticipant } = lastRoom();
      const [old] = await localParticipant.createTracks.mock.results[0].value;
      await voice.toggleMute();
      choice.chooseMicrophone(headset);
      await vi.waitFor(() => expect(old.stop).toHaveBeenCalled());
      expect(opened()).toEqual(['default']);
      await voice.toggleMute();
      expect(opened()).toEqual(['default', 'headset']);
      expect(localParticipant.isMicrophoneEnabled).toBe(true);
    });

    it('opens a microphone again after an unplugged one, on the next press', async () => {
      await voice.joinVoice(raid, access(true, pushToTalk));
      const { localParticipant } = lastRoom();
      const [old] = await localParticipant.createTracks.mock.results[0].value;
      old.mediaStreamTrack.readyState = 'ended';
      await voice.setTalking(true);
      expect(localParticipant.createTracks).toHaveBeenCalledTimes(2);
      expect(localParticipant.isMicrophoneEnabled).toBe(true);
    });

    it('ends on the last of two quick choices', async () => {
      await voice.joinVoice(raid, access());
      const { localParticipant } = lastRoom();
      choice.chooseMicrophone(headset);
      choice.chooseMicrophone(webcam);
      await vi.waitFor(() => expect(opened().at(-1)).toBe('webcam'));
      await vi.waitFor(() =>
        expect(localParticipant.isMicrophoneEnabled).toBe(true),
      );
      const tracks = await Promise.all(
        localParticipant.createTracks.mock.results.map(({ value }) => value),
      );
      const running = tracks.filter(
        ([track]) => track.stop.mock.calls.length === 0,
      );
      expect(running).toEqual([tracks.at(-1)]);
    });
  });
});
