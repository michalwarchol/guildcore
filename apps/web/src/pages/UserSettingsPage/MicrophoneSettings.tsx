import { MicrophoneSelect } from '../../components/MicrophoneSelect/MicrophoneSelect';
import { MicrophoneTest } from '../../components/MicrophoneTest/MicrophoneTest';
import {
  chooseMicrophone,
  useMicrophoneChoice,
} from '../../voice/microphone-choice';
import type { MicrophoneProblem } from '../../voice/microphone-problem';
import { useMicrophoneTest } from '../../voice/use-microphone-test';
import { useMicrophones } from '../../voice/use-microphones';
import { useVoiceSession } from '../../voice/voice-session';
import styles from './UserSettingsPage.module.scss';

const problemTexts: Record<MicrophoneProblem, string> = {
  blocked:
    'Your microphone is blocked. Allow it in the browser, then try again.',
  missing: 'No microphone was found.',
  failed: 'Your microphone could not be used.',
};

/** The microphone of this browser; nothing here is sent to the server. */
export function MicrophoneSettings(): React.JSX.Element {
  const choice = useMicrophoneChoice();
  const { microphones, allowed, problem, allow, refresh } = useMicrophones();
  const test = useMicrophoneTest(refresh);
  const { call } = useVoiceSession();
  const shownProblem = test.problem ?? problem;

  return (
    <>
      <MicrophoneSelect
        value={choice}
        microphones={microphones}
        allowed={allowed}
        disabled={test.status === 'starting' || test.status === 'recording'}
        onChange={chooseMicrophone}
        onAllow={() => {
          test.clearProblem();
          void allow();
        }}
      />
      <MicrophoneTest
        status={test.status}
        seconds={test.seconds}
        inCall={call !== null}
        onStart={() => void test.start()}
        onFinish={test.finish}
        onReplay={() => void test.replay()}
      />
      {shownProblem ? (
        <p className={styles.alert} role="alert">
          {problemTexts[shownProblem]}
        </p>
      ) : null}
    </>
  );
}
