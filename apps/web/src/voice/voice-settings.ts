export type VoiceInputMode = 'voice_activity' | 'push_to_talk';

export type VoiceSettings = {
  inputMode: VoiceInputMode;
  /** `KeyboardEvent.code` of the push-to-talk key; null when none is set. */
  voiceKey: string | null;
};

export const defaultVoiceSettings: VoiceSettings = {
  inputMode: 'voice_activity',
  voiceKey: null,
};
