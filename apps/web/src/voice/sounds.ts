import muteUrl from '../assets/sounds/mute.wav';
import unmuteUrl from '../assets/sounds/unmute.wav';
import joinUrl from '../assets/sounds/voice-join.wav';
import leaveUrl from '../assets/sounds/voice-leave.wav';

export type SoundName = 'voice-join' | 'voice-leave' | 'mute' | 'unmute';

const urls: Record<SoundName, string> = {
  'voice-join': joinUrl,
  'voice-leave': leaveUrl,
  mute: muteUrl,
  unmute: unmuteUrl,
};

const players = new Map<SoundName, HTMLAudioElement>();

/** Plays a short effect from its start. Never fails: a call goes on without. */
export async function playSound(name: SoundName): Promise<void> {
  try {
    let player = players.get(name);
    if (!player) {
      player = new Audio(urls[name]);
      players.set(name, player);
    }
    player.currentTime = 0;
    await player.play();
  } catch {
    // The browser blocks sound until a click, or could not load the file.
  }
}
