import type { MicrophoneTestStatus } from '../../voice/use-microphone-test';
import { Button } from '../Button/Button';
import { IconButton } from '../IconButton/IconButton';
import { Icons } from '../Icons/Icons';
import styles from './MicrophoneTest.module.scss';

type MicrophoneTestProps = {
  status: MicrophoneTestStatus;
  /** Length of the recording so far. */
  seconds: number;
  /** Whether a call is going on, which the test must not reach. */
  inCall: boolean;
  onStart: () => void;
  onFinish: () => void;
  onReplay: () => void;
};

const statusTexts: Record<MicrophoneTestStatus, string> = {
  idle: 'Record yourself and hear how you sound.',
  starting: 'Waiting for the microphone…',
  recording: 'Recording…',
  playing: 'Playing your recording.',
  recorded: 'Only you can hear the recording. It is not saved.',
};

export function MicrophoneTest({
  status,
  seconds,
  inCall,
  onStart,
  onFinish,
  onReplay,
}: MicrophoneTestProps): React.JSX.Element {
  const recording = status === 'recording';

  function onClick(): void {
    if (recording) {
      onFinish();
    } else if (status !== 'starting') {
      onStart();
    }
  }

  return (
    <div className={styles.field}>
      <div className={styles.text}>
        <span className={styles.label}>Microphone test</span>
        <span className={styles.note}>
          <span role="status">{statusTexts[status]}</span>
          {recording ? (
            // Outside the status, or it would be read out every second.
            <span className={styles.time}> {formatSeconds(seconds)}</span>
          ) : null}
        </span>
        {inCall ? (
          <span className={styles.note}>
            Others in the call cannot hear you during the test.
          </span>
        ) : null}
      </div>
      <div className={styles.controls}>
        <Button
          variant={recording ? 'primary' : 'outline'}
          // Not `disabled`, which would take the focus away.
          aria-disabled={status === 'starting'}
          onClick={onClick}
          className={styles.testButton}
        >
          {recording ? 'Finish' : 'Test'}
        </Button>
        {status === 'recorded' ? (
          <IconButton
            icon={Icons.Play}
            variant="outline"
            aria-label="Play again"
            title="Play again"
            className={styles.replayButton}
            onClick={onReplay}
          />
        ) : null}
      </div>
    </div>
  );
}

function formatSeconds(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
