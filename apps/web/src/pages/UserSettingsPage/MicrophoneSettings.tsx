import { MicrophoneSelect } from '../../components/MicrophoneSelect/MicrophoneSelect';
import { MicrophoneTest } from '../../components/MicrophoneTest/MicrophoneTest';
import type {
  Microphone,
  MicrophoneChoice,
} from '../../voice/microphone-choice';
import type { MicrophoneProblem } from '../../voice/microphone-problem';
import type { MicrophoneTestStatus } from '../../voice/use-microphone-test';
import styles from './UserSettingsPage.module.scss';

const problemTexts: Record<MicrophoneProblem, string> = {
  blocked:
    'Your microphone is blocked. Allow it in the browser, then try again.',
  missing: 'No microphone was found.',
  failed: 'Your microphone could not be used.',
};

export type MicrophoneSettingsProps = {
  choice: MicrophoneChoice;
  microphones: readonly Microphone[];
  allowed: boolean;
  problem: MicrophoneProblem | null;
  testStatus: MicrophoneTestStatus;
  testSeconds: number;
  inCall: boolean;
  onChoose: (choice: MicrophoneChoice) => void;
  onAllow: () => void;
  onStartTest: () => void;
  onFinishTest: () => void;
  onReplayTest: () => void;
};

/** The microphone of this browser; nothing here is sent to the server. */
export function MicrophoneSettings({
  choice,
  microphones,
  allowed,
  problem,
  testStatus,
  testSeconds,
  inCall,
  onChoose,
  onAllow,
  onStartTest,
  onFinishTest,
  onReplayTest,
}: MicrophoneSettingsProps): React.JSX.Element {
  return (
    <>
      <MicrophoneSelect
        value={choice}
        microphones={microphones}
        allowed={allowed}
        disabled={testStatus === 'starting' || testStatus === 'recording'}
        onChange={onChoose}
        onAllow={onAllow}
      />
      <MicrophoneTest
        status={testStatus}
        seconds={testSeconds}
        inCall={inCall}
        onStart={onStartTest}
        onFinish={onFinishTest}
        onReplay={onReplayTest}
      />
      {problem ? (
        <p className={styles.alert} role="alert">
          {problemTexts[problem]}
        </p>
      ) : null}
    </>
  );
}
