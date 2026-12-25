import type {
  DisconnectReason,
  LocalTrack,
  Participant,
  RemoteTrack,
  Room,
  TrackPublication,
} from 'livekit-client';
import { useSyncExternalStore } from 'react';
import {
  getMicrophoneChoice,
  openChosenMicrophone,
  subscribeMicrophoneChoice,
} from './microphone-choice';
import { microphoneProblem } from './microphone-problem';
import {
  FULL_VOLUME,
  getParticipantVolume,
  subscribeParticipantVolumes,
} from './participant-volume';
import { listenForKey } from './push-to-talk';
import { playSound } from './sounds';
import { defaultVoiceSettings, type VoiceSettings } from './voice-settings';

type LiveKit = typeof import('livekit-client');

/**
 * Off: muted, and not published at all. Ready: published but silent, waiting
 * for the push-to-talk key. Others tell the two apart by the publication.
 */
type MicrophoneState = 'off' | 'ready' | 'live';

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
  settings: VoiceSettings;
};

export type VoicePerson = {
  userId: string;
  /** Cannot be heard; not merely silent, as between push-to-talk presses. */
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
  /** How the user transmits; current while in a call. */
  settings: VoiceSettings;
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
  settings: defaultVoiceSettings,
  notice: null,
};
const listeners = new Set<() => void>();

let livekit: LiveKit | null = null;
let room: Room | null = null;
/** Changes with every join and leave, so an overtaken one can tell. */
let attempt = 0;
/** The user's own choice, kept while deafening silences them as well. */
let selfMuted = false;
/** Whether the push-to-talk key is held. */
let talking = false;
let stopKey: (() => void) | null = null;
/**
 * What plays each remote track. Kept here because the SDK has already let go
 * of the element when it reports a track as gone.
 */
const players = new Map<RemoteTrack, HTMLMediaElement>();
/** This call's microphone, kept while muted so that unmuting is quick. */
let microphone: LocalTrack | null = null;
/** The choice `microphone` was opened for; undefined is the default one. */
let microphoneDevice: string | undefined;
/** Everything that keeps the microphone silent for now, as a test does. */
const silencers = new Set<symbol>();
/** The run that is bringing a room's microphone to the wanted state. */
let microphoneRun: { room: Room; done: Promise<void> } | null = null;
/** The others in the call, as last announced by a sound. */
let present: ReadonlySet<string> = new Set();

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
  const knownSettings = session.settings;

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
      // Settings saved while connecting are newer than those of the join.
      settings:
        session.settings === knownSettings ? access.settings : session.settings,
      soundBlocked: !joining.canPlaybackAudio,
    });
    present = new Set(joining.remoteParticipants.keys());
    void playSound('voice-join');
    refreshPeople(joining);
    followKey();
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

/** Changes how the user transmits, also during a call. */
export async function applyVoiceSettings(
  settings: VoiceSettings,
): Promise<void> {
  update({ settings });
  followKey();
  await applyMicrophone();
}

/** Opens the microphone in push-to-talk mode, unless the user is muted. */
export async function setTalking(held: boolean): Promise<void> {
  if (talking !== held) {
    talking = held;
    await applyMicrophone();
  }
}

/**
 * Keeps others from hearing the user until the returned function is called,
 * without showing the user as muted. Resolves once the microphone is silent.
 */
export async function silenceMicrophone(): Promise<() => void> {
  const silencer = Symbol('silencer');
  silencers.add(silencer);
  await applyMicrophone();
  return () => {
    if (silencers.delete(silencer)) {
      void applyMicrophone();
    }
  };
}

/** Listens for the push-to-talk key while it can have an effect. */
function followKey(): void {
  stopKey?.();
  stopKey = null;
  talking = false;
  const { inputMode, voiceKey } = session.settings;
  if (
    room &&
    session.status !== 'connecting' &&
    session.canSpeak &&
    inputMode === 'push_to_talk' &&
    voiceKey
  ) {
    stopKey = listenForKey(voiceKey, (held) => void setTalking(held));
  }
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
  if (session.status === 'connected' || session.status === 'reconnecting') {
    void playSound('voice-leave');
  }
  attempt += 1;
  closeRoom();
  update({ ...idle, notice });
}

function closeRoom(): void {
  const closing = room;
  room = null;
  followKey();
  // The SDK stops only published tracks, and a muted one is not published.
  microphone?.stop();
  microphone = null;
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
  const peopleChanged = whileOpen(() => {
    refreshPeople(created);
    queueMicrotask(() => announceChanges(created));
  });

  created
    .on(RoomEvent.TrackSubscribed, (track) => {
      if (room === created && track.kind === sdk.Track.Kind.Audio) {
        play(track);
        applyDeafen(created);
        applyVolumes(created);
      }
    })
    .on(RoomEvent.TrackUnsubscribed, (track) => detach(track))
    .on(RoomEvent.ParticipantConnected, peopleChanged)
    .on(RoomEvent.ParticipantDisconnected, peopleChanged)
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
        peopleChanged();
        applyDeafen(created);
        applyVolumes(created);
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
      muted: !microphoneOf(participant),
      speaking: participant.isSpeaking,
    }));
  update({ people });
}

/**
 * Plays a sound when others came or went. Compares who is there instead of
 * trusting single events: on a full reconnect the SDK reports everyone as gone
 * just before `Reconnecting`, and as new just after `Reconnected`. Run it once
 * such a burst is over.
 */
function announceChanges(from: Room): void {
  if (room !== from || session.status !== 'connected') {
    return;
  }
  const before = present;
  const now = new Set(from.remoteParticipants.keys());
  present = now;
  if (session.deafened) {
    return;
  }
  if ([...now].some((identity) => !before.has(identity))) {
    void playSound('voice-join');
  } else if ([...before].some((identity) => !now.has(identity))) {
    void playSound('voice-leave');
  }
}

function byArrival(left: Participant, right: Participant): number {
  return (
    (left.joinedAt?.getTime() ?? 0) - (right.joinedAt?.getTime() ?? 0) ||
    left.identity.localeCompare(right.identity)
  );
}

function wantedMicrophone(): MicrophoneState {
  if (session.muted) {
    return 'off';
  }
  if (silencers.size > 0) {
    return 'ready';
  }
  return session.settings.inputMode === 'voice_activity' || talking
    ? 'live'
    : 'ready';
}

/**
 * Brings the microphone to the wanted state. One run at a time: a change
 * during a run is picked up by it, so a quick press and release of the
 * push-to-talk key cannot leave the microphone open.
 */
async function applyMicrophone(): Promise<void> {
  const used = room;
  if (!used || session.status === 'connecting' || !session.canSpeak) {
    return;
  }
  if (microphoneRun?.room !== used) {
    const run = { room: used, done: matchMicrophone(used) };
    microphoneRun = run;
    void run.done.finally(() => {
      if (microphoneRun === run) {
        microphoneRun = null;
      }
    });
  }
  await microphoneRun?.done;
}

/** Without a microphone the user stays in the call and can still listen. */
async function matchMicrophone(used: Room): Promise<void> {
  let state: MicrophoneState;
  let device: string | undefined;
  do {
    state = wantedMicrophone();
    device = getMicrophoneChoice()?.deviceId;
    try {
      // A track ends when its device is unplugged. Unmuting it would ask for
      // that same device again.
      if (
        microphone &&
        (microphoneDevice !== device ||
          microphone.mediaStreamTrack.readyState === 'ended')
      ) {
        await dropMicrophone(used, microphone);
      }
      await setMicrophone(used, state);
    } catch (error) {
      if (room !== used) {
        return;
      }
      state = 'off';
      selfMuted = true;
      update({ muted: true, notice: problemNotices[microphoneProblem(error)] });
    }
    if (room !== used) {
      return;
    }
    refreshPeople(used);
  } while (
    state !== wantedMicrophone() ||
    device !== getMicrophoneChoice()?.deviceId
  );
}

/**
 * Lets go of the microphone so that the wanted one is opened. LiveKit can
 * switch by itself, but on a silent track only at the next unmute, which
 * would cut off the first push-to-talk press.
 */
async function dropMicrophone(used: Room, dropped: LocalTrack): Promise<void> {
  microphone = null;
  try {
    if (microphoneOf(used.localParticipant)) {
      await used.localParticipant.unpublishTrack(dropped, true);
    }
  } finally {
    dropped.stop();
  }
}

async function setMicrophone(
  used: Room,
  state: MicrophoneState,
): Promise<void> {
  const { localParticipant } = used;
  if (state === 'off') {
    const published = microphoneOf(localParticipant)?.track;
    if (published) {
      // Silent at once; withdrawing the track takes a round trip.
      await localParticipant.setMicrophoneEnabled(false);
      await localParticipant.unpublishTrack(published as LocalTrack, false);
    }
    return;
  }
  if (!microphoneOf(localParticipant)) {
    await publishSilently(used);
    if (wantedMicrophone() !== state) {
      return;
    }
  }
  await localParticipant.setMicrophoneEnabled(state === 'live');
}

function microphoneOf(participant: Participant): TrackPublication | undefined {
  return [...participant.trackPublications.values()].find(
    (publication) => publication.source === livekit?.Track.Source.Microphone,
  );
}

/**
 * Publishes the microphone without sending sound, so in push-to-talk the
 * browser asks for permission on joining and the first press is not cut off.
 */
async function publishSilently(used: Room): Promise<void> {
  const track = await openMicrophone(used);
  try {
    await track.mute();
    if (room !== used) {
      throw new Error('The call ended');
    }
    await used.localParticipant.publishTrack(track);
  } catch (error) {
    track.stop();
    if (microphone === track) {
      microphone = null;
    }
    throw error;
  }
}

async function openMicrophone(used: Room): Promise<LocalTrack> {
  if (microphone) {
    return microphone;
  }
  const device = getMicrophoneChoice()?.deviceId;
  const [track] = await openChosenMicrophone((audio) =>
    used.localParticipant.createTracks({ audio }),
  );
  if (room === used) {
    microphone = track;
    microphoneDevice = device;
  }
  return track;
}

const problemNotices = {
  blocked: VOICE_NOTICES.microphoneBlocked,
  missing: VOICE_NOTICES.microphoneMissing,
  failed: VOICE_NOTICES.microphoneFailed,
} as const;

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

/**
 * Plays everyone as loud as this user chose. Full volume is set as well: the
 * SDK reuses audio elements, which keep the volume of whoever had them before.
 */
function applyVolumes(target: Room): void {
  for (const participant of target.remoteParticipants.values()) {
    participant.setVolume(
      getParticipantVolume(participant.identity) / FULL_VOLUME,
    );
  }
}

function play(track: RemoteTrack): void {
  const element = track.attach();
  element.hidden = true;
  players.set(track, element);
  document.body.append(element);
}

function detach(track: RemoteTrack | undefined): void {
  if (track) {
    track.detach();
    players.get(track)?.remove();
    players.delete(track);
  }
}

subscribeMicrophoneChoice(() => void applyMicrophone());
subscribeParticipantVolumes(() => {
  if (room) {
    applyVolumes(room);
  }
});
