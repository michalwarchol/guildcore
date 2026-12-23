import { useEffect, useSyncExternalStore } from 'react';
import {
  chooseMicrophone,
  useMicrophoneChoice,
} from '../../voice/microphone-choice';
import { useMicrophoneTest } from '../../voice/use-microphone-test';
import { useMicrophones } from '../../voice/use-microphones';
import {
  getVoiceSession,
  subscribeVoiceSession,
} from '../../voice/voice-session';
import type { MicrophoneSettingsProps } from './MicrophoneSettings';

function isInCall(): boolean {
  return getVoiceSession().call !== null;
}

/** `visible` is whether the user sees the settings; a test ends without it. */
export function useMicrophoneSettings(
  visible: boolean,
): MicrophoneSettingsProps {
  const choice = useMicrophoneChoice();
  const { microphones, allowed, problem, allow, refresh } = useMicrophones();
  const test = useMicrophoneTest(refresh);
  // Not the whole session, which changes whenever somebody speaks.
  const inCall = useSyncExternalStore(subscribeVoiceSession, isInCall);
  const { discard } = test;

  // The hidden tab stays mounted, so nothing else would stop the recording.
  useEffect(() => {
    if (!visible) {
      discard();
    }
  }, [discard, visible]);

  return {
    choice,
    microphones,
    allowed,
    problem: test.problem ?? problem,
    testStatus: test.status,
    testSeconds: test.seconds,
    inCall,
    onChoose: chooseMicrophone,
    onAllow: () => {
      test.clearProblem();
      void allow();
    },
    onStartTest: () => void test.start(),
    onFinishTest: test.finish,
    onReplayTest: () => void test.replay(),
  };
}
