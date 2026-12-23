import { useEffect, useId, useState } from 'react';
import {
  useAcceptInvitation,
  useInvitationPreview,
} from '../../api/invitations';
import { formatMessageTime } from '../MessageRow/format-message-time';
import { Button } from '../Button/Button';
import { Dialog } from '../Dialog/Dialog';
import { LoadingIndicator } from '../LoadingIndicator/LoadingIndicator';
import styles from './InviteModal.module.scss';

type InviteModalProps = {
  token: string | null;
  open: boolean;
  onClose: () => void;
  onAccepted: (guildId: string) => void;
};

export function InviteModal({
  token,
  open,
  onClose,
  onAccepted,
}: InviteModalProps): React.JSX.Element {
  const titleId = useId();
  const preview = useInvitationPreview(token, open);
  const accept = useAcceptInvitation();
  const [acceptError, setAcceptError] = useState<string | null>(null);
  const guild = preview.data?.guild;
  const title = guild ? `Join ${guild.name}` : 'Guild invitation';

  useEffect(() => {
    setAcceptError(null);
  }, [token, open]);

  async function onAccept(): Promise<void> {
    if (!token) {
      return;
    }
    setAcceptError(null);
    try {
      const joined = await accept.mutateAsync(token);
      onAccepted(joined.id);
    } catch {
      setAcceptError('This invitation is no longer valid.');
    }
  }

  return (
    <Dialog open={open} onClose={onClose} title={title} titleId={titleId}>
      {open && preview.isLoading ? (
        <p className={styles.body}>
          <LoadingIndicator label="Loading invitation" />
        </p>
      ) : null}
      {preview.isError ? (
        <p className={styles.body} role="alert">
          This invitation is no longer valid.
        </p>
      ) : null}
      {preview.data ? (
        <div className={styles.body}>
          <p>
            {preview.data.alreadyMember
              ? `You are already a member of ${preview.data.guild.name}.`
              : `You've been invited to ${preview.data.guild.name}.`}
          </p>
          <p>Expires {formatMessageTime(preview.data.expiresAt)}.</p>
        </div>
      ) : null}
      {acceptError ? (
        <p className={styles.body} role="alert">
          {acceptError}
        </p>
      ) : null}
      <div className={styles.actions}>
        <Button type="button" variant="outline" onClick={onClose}>
          Dismiss
        </Button>
        {preview.data ? (
          <Button
            type="button"
            disabled={accept.isPending}
            aria-busy={accept.isPending}
            onClick={() => {
              void onAccept();
            }}
          >
            Accept
          </Button>
        ) : null}
      </div>
    </Dialog>
  );
}
