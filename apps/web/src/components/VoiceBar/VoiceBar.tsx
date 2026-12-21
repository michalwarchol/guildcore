import type { VoiceSession } from '../../voice/voice-session';
import { Button } from '../Button/Button';
import { IconButton } from '../IconButton/IconButton';
import { Icons } from '../Icons/Icons';
import styles from './VoiceBar.module.scss';

export type VoiceBarProps = {
  channelName: string;
  status: Exclude<VoiceSession['status'], 'idle'>;
  canSpeak: boolean;
  muted: boolean;
  deafened: boolean;
  soundBlocked: boolean;
  onToggleMute: () => void;
  onToggleDeafen: () => void;
  onEnableSound: () => void;
  onLeave: () => void;
};

const STATUS_LABELS: Record<VoiceBarProps['status'], string> = {
  connecting: 'Connecting',
  connected: 'Voice connected',
  reconnecting: 'Reconnecting',
};

/** The current call and its controls. */
export function VoiceBar({
  channelName,
  status,
  canSpeak,
  muted,
  deafened,
  soundBlocked,
  onToggleMute,
  onToggleDeafen,
  onEnableSound,
  onLeave,
}: VoiceBarProps): React.JSX.Element {
  return (
    <section className={styles.bar} aria-label="Voice call">
      <div className={styles.call}>
        <p className={styles.status} data-status={status} role="status">
          {STATUS_LABELS[status]}
        </p>
        <p className={styles.channel}>{channelName}</p>
        {canSpeak ? null : (
          <p className={styles.hint}>You can only listen here</p>
        )}
      </div>
      {soundBlocked ? (
        <Button type="button" onClick={onEnableSound}>
          Enable sound
        </Button>
      ) : null}
      <div className={styles.controls}>
        {canSpeak ? (
          <IconButton
            icon={muted ? Icons.MicrophoneOff : Icons.Microphone}
            variant="outline"
            className={muted ? styles.off : undefined}
            aria-label="Mute"
            aria-pressed={muted}
            title={muted ? 'Unmute' : 'Mute'}
            onClick={onToggleMute}
          />
        ) : null}
        <IconButton
          icon={deafened ? Icons.HeadphonesOff : Icons.Headphones}
          variant="outline"
          className={deafened ? styles.off : undefined}
          aria-label="Deafen"
          aria-pressed={deafened}
          title={deafened ? 'Undeafen' : 'Deafen'}
          onClick={onToggleDeafen}
        />
        <IconButton
          icon={Icons.HangUp}
          variant="danger"
          aria-label="Leave voice"
          title="Leave voice"
          onClick={onLeave}
        />
      </div>
    </section>
  );
}
