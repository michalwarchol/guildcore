import { useId } from 'react';
import { Button } from '../Button/Button';
import { Dialog } from '../Dialog/Dialog';
import styles from './RemoveChannelDialog.module.scss';

export type RemoveChannelDialogProps = {
  open: boolean;
  channelName?: string;
  pending?: boolean;
  error?: string | null;
  onCancel: () => void;
  onConfirm: () => void;
};

/** Asks a manager to confirm removing a channel for good. */
export function RemoveChannelDialog({
  open,
  channelName,
  pending = false,
  error = null,
  onCancel,
  onConfirm,
}: RemoveChannelDialogProps): React.JSX.Element {
  const titleId = useId();
  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!pending) {
          onCancel();
        }
      }}
      title="Remove channel"
      titleId={titleId}
    >
      <p className={styles.confirm}>
        Remove {channelName}? This cannot be undone.
      </p>
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
      <div className={styles.actions}>
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          onClick={onCancel}
        >
          Cancel
        </Button>
        <Button
          type="button"
          disabled={pending}
          aria-busy={pending || undefined}
          onClick={onConfirm}
        >
          Remove channel
        </Button>
      </div>
    </Dialog>
  );
}
