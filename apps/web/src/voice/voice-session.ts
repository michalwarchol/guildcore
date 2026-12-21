import type {
  DisconnectReason,
  Participant,
  RemoteTrack,
  Room,
} from 'livekit-client';
import { useSyncExternalStore } from 'react';

type LiveKit = typeof import('livekit-client');

export type VoiceStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting';

export type VoiceCall = {
  guildId: string;
  channelId: string;
  channelName: string;
};

/** What the API returns for a join; the token is good for one channel. */
export type VoiceAccess = {
  url: string;
  token: string;
  canSpeak: boolean;
};

export type VoicePerson = {
  userId: string;
  muted: boolean;
  speaking: boolean;
};

export type VoiceSession = {
  status: VoiceStatus;
  /** The channel being joined or talked in; null while idle. */
  call: VoiceCall | null;
  /** Everyone in the call, this user included, longest there first. */
  people: readonly VoicePerson[];
  /** False when the user may only listen in this channel. */
  canSpeak: boolean;
  /** Whether the user is silent, by muting or by deafening. */
  muted: boolean;
  deafened: boolean;
  /** The browser waits for a click before it plays sound. */
  soundBlocked: boolean;
  /** Why the call ended or cannot be used fully. */
  notice: string | null;
};

export const VOICE_NOTICES = {
  failed: 'Could not connect to voice. Try again.',
  lost: 'The voice connection was lost.',
  removed: 'You were disconnected from the voice channel.',
  elsewhere: 'You joined voice from another tab or device.',
  microphoneBlocked:
    'Your microphone is blocked, so others cannot hear you. Allow it in the browser, then unmute.',
  microphoneMissing: 'No microphone was found, so others cannot hear you.',
  microphoneFailed: 'Your microphone could not be used.',
} as const;

const idle = {
  status: 'idle',
  call: null,
  people: [],
  canSpeak: true,
  soundBlocked: false,
} as const satisfies Partial<VoiceSession>;

let session: VoiceSession = {
  ...idle,
  muted: false,
  deafened: false,
  notice: null,
};
const listeners = new Set<() => void>();

let livekit: LiveKit | null = null;
let room: Room | null = null;
/** Changes with every join and leave, so an overtaken one can tell. */
let attempt = 0;
/** The user's own choice, kept while deafening silences them as well. */
let selfMuted = false;

function update(change: Partial<VoiceSession>): void {
  session = { ...session, ...change };
  for (const listener of listeners) {
    listener();
  }
}

export function getVoiceSession(): VoiceSession {
  return session;
}

export function subscribeVoiceSession(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useVoiceSession(): VoiceSession {
  return useSyncExternalStore(subscribeVoiceSession, getVoiceSession);
}

export function dismissVoiceNotice(): void {
  update({ notice: null });
}

/**
 * Joins a voice channel, leaving the current one. The call lives outside React
 * so it goes on while the user moves between pages. `requestAccess` asks the
 * API for a token; `describeError` words a refusal.
 */
export async function joinVoice(
  call: VoiceCall,
  requestAccess: () => Promise<VoiceAccess>,
  describeError: (error: unknown) => string = () => VOICE_NOTICES.failed,
): Promise<void> {
  if (session.call?.channelId === call.channelId) {
    return;
  }
  attempt += 1;
  const current = attempt;
  closeRoom();
  update({ ...idle, status: 'connecting', call, notice: null });

  let joining: Room | null = null;
  try {
    const [access, sdk] = await Promise.all([requestAccess(), loadLiveKit()]);
    if (current !== attempt) {
      return;
    }
    joining = createRoom(sdk);
    room = joining;
    await joining.connect(access.url, access.token);
    if (current !== attempt) {
      return;
    }
    update({
      status: 'connected',
      canSpeak: access.canSpeak,
      soundBlocked: !joining.canPlaybackAudio,
    });
    refreshPeople(joining);
    await applyMicrophone();
  } catch (error) {
    if (current !== attempt) {
      return;
    }
    end(describeError(error));
  }
}

/** Hangs up. Does nothing when there is no call. */
export function leaveVoice(): void {
  if (session.call) {
    end(null);
  }
}

/** Speaking again also ends deafening: nobody talks to people unheard. */
export async function toggleMute(): Promise<void> {
  const silent = selfMuted || session.deafened;
  selfMuted = !silent;
  await applyChoices(false);
}

/** Stops all incoming sound, and the microphone with it. */
export async function toggleDeafen(): Promise<void> {
  await applyChoices(!session.deafened);
}

/** Call from a click: browsers only allow sound to start from one. */
export async function enableSound(): Promise<void> {
  try {
    await room?.startAudio();
  } catch {
    // Still blocked; the button stays.
  }
}

async function applyChoices(deafened: boolean): Promise<void> {
  update({ deafened, muted: selfMuted || deafened });
  if (room) {
    applyDeafen(room);
  }
  await applyMicrophone();
}

function end(notice: string | null): void {
  attempt += 1;
  closeRoom();
  update({ ...idle, notice });
}

function closeRoom(): void {
  const closing = room;
  room = null;
  if (!closing) {
    return;
  }
  for (const participant of closing.remoteParticipants.values()) {
    for (const publication of participant.trackPublications.values()) {
      detach(publication.track as RemoteTrack | undefined);
    }
  }
  closing.removeAllListeners();
  void closing.disconnect();
}

/** The SDK is large and most visits never join a call, so it loads here. */
async function loadLiveKit(): Promise<LiveKit> {
  livekit ??= await import('livekit-client');
  return livekit;
}

function createRoom(sdk: LiveKit): Room {
  const created = new sdk.Room({
    audioCaptureDefaults: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
    publishDefaults: { audioPreset: sdk.AudioPresets.speech, dtx: true },
  });
  const { RoomEvent } = sdk;

  /** Events of a room that was already left are ignored. */
  function whileOpen(action: () => void): () => void {
    return () => {
      if (room === created) {
        action();
      }
    };
  }
  const refresh = whileOpen(() => refreshPeople(created));

  created
    .on(RoomEvent.TrackSubscribed, (track) => {
      if (room === created && track.kind === sdk.Track.Kind.Audio) {
        play(track);
        applyDeafen(created);
      }
    })
    .on(RoomEvent.TrackUnsubscribed, (track) => detach(track))
    .on(RoomEvent.ParticipantConnected, refresh)
    .on(RoomEvent.ParticipantDisconnected, refresh)
    .on(RoomEvent.TrackPublished, refresh)
    .on(RoomEvent.TrackUnpublished, refresh)
    .on(RoomEvent.LocalTrackPublished, refresh)
    .on(RoomEvent.LocalTrackUnpublished, refresh)
    .on(RoomEvent.TrackMuted, refresh)
    .on(RoomEvent.TrackUnmuted, refresh)
    .on(RoomEvent.ActiveSpeakersChanged, refresh)
    .on(
      RoomEvent.AudioPlaybackStatusChanged,
      whileOpen(() => update({ soundBlocked: !created.canPlaybackAudio })),
    )
    .on(
      RoomEvent.Reconnecting,
      whileOpen(() => update({ status: 'reconnecting' })),
    )
    .on(
      RoomEvent.Reconnected,
      whileOpen(() => {
        update({ status: 'connected' });
        refreshPeople(created);
        applyDeafen(created);
      }),
    )
    .on(RoomEvent.Disconnected, (reason) => {
      // A failed connect is reported by joinVoice, which can say more.
      if (room === created && session.status !== 'connecting') {
        end(disconnectNotice(sdk, reason));
      }
    });
  return created;
}

function disconnectNotice(
  sdk: LiveKit,
  reason: DisconnectReason | undefined,
): string {
  switch (reason) {
    case sdk.DisconnectReason.DUPLICATE_IDENTITY:
      return VOICE_NOTICES.elsewhere;
    case sdk.DisconnectReason.PARTICIPANT_REMOVED:
    case sdk.DisconnectReason.ROOM_DELETED:
      return VOICE_NOTICES.removed;
    default:
      return VOICE_NOTICES.lost;
  }
}

function refreshPeople(from: Room): void {
  const people = [from.localParticipant, ...from.remoteParticipants.values()]
    .sort(byArrival)
    .map((participant) => ({
      userId: participant.identity,
      muted: !participant.isMicrophoneEnabled,
      speaking: participant.isSpeaking,
    }));
  update({ people });
}

function byArrival(left: Participant, right: Participant): number {
  return (
    (left.joinedAt?.getTime() ?? 0) - (right.joinedAt?.getTime() ?? 0) ||
    left.identity.localeCompare(right.identity)
  );
}

/** Without a microphone the user stays in the call and can still listen. */
async function applyMicrophone(): Promise<void> {
  const used = room;
  if (!used || session.status === 'connecting' || !session.canSpeak) {
    return;
  }
  try {
    await used.localParticipant.setMicrophoneEnabled(!session.muted);
  } catch (error) {
    if (room !== used) {
      return;
    }
    selfMuted = true;
    update({ muted: true, notice: microphoneNotice(error) });
  }
  if (room === used) {
    refreshPeople(used);
  }
}

function microphoneNotice(error: unknown): string {
  const name = error instanceof Error ? error.name : '';
  if (name === 'NotAllowedError') {
    return VOICE_NOTICES.microphoneBlocked;
  }
  if (name === 'NotFoundError') {
    return VOICE_NOTICES.microphoneMissing;
  }
  return VOICE_NOTICES.microphoneFailed;
}

/**
 * Asks LiveKit to stop sending sound. Muting the audio elements would not
 * hold: the SDK unmutes them whenever it starts playback.
 */
function applyDeafen(target: Room): void {
  for (const participant of target.remoteParticipants.values()) {
    for (const publication of participant.trackPublications.values()) {
      if ('setEnabled' in publication) {
        publication.setEnabled(!session.deafened);
      }
    }
  }
}

function play(track: RemoteTrack): void {
  const element = track.attach();
  element.hidden = true;
  document.body.append(element);
}

function detach(track: RemoteTrack | undefined): void {
  for (const element of track?.detach() ?? []) {
    element.remove();
  }
}
