import {
  dismissVoiceNotice,
  enableSound,
  leaveVoice,
  toggleDeafen,
  toggleMute,
  useVoiceSession,
} from '../../voice/voice-session';
import { Alert } from '../Alert/Alert';
import { VoiceBar } from './VoiceBar';

/** The bar for the call in progress, and why the last one ended. */
export function LiveVoiceBar(): React.JSX.Element {
  const session = useVoiceSession();

  return (
    <>
      {session.call && session.status !== 'idle' ? (
        <VoiceBar
          channelName={session.call.channelName}
          status={session.status}
          canSpeak={session.canSpeak}
          muted={session.muted}
          deafened={session.deafened}
          soundBlocked={session.soundBlocked}
          settings={session.settings}
          onToggleMute={() => void toggleMute()}
          onToggleDeafen={() => void toggleDeafen()}
          onEnableSound={() => void enableSound()}
          onLeave={leaveVoice}
        />
      ) : null}
      {session.notice ? (
        <Alert
          message={session.notice}
          variant="danger"
          onDismiss={dismissVoiceNotice}
        />
      ) : null}
    </>
  );
}
