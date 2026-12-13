import { useId } from 'react';
import { Button } from '../Button/Button';
import { Dialog } from '../Dialog/Dialog';
import styles from './RemoveEventDialog.module.scss';

export type RemoveEventDialogProps = {
  open: boolean;
  eventName: string;
  pending?: boolean;
  error?: string | null;
  onCancel: () => void;
  onConfirm: () => void;
};

export function RemoveEventDialog({
  open,
  eventName,
  pending = false,
  error = null,
  onCancel,
  onConfirm,
}: RemoveEventDialogProps): React.JSX.Element {
  const titleId = useId();
  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!pending) {
          onCancel();
        }
      }}
      title="Remove event"
      titleId={titleId}
    >
      <p className={styles.confirm}>
        Remove <strong>{eventName}</strong>? Its message in the channel and the
        list of who is going are removed too. This cannot be undone.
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
          variant="danger"
          disabled={pending}
          aria-busy={pending || undefined}
          onClick={onConfirm}
        >
          Remove event
        </Button>
      </div>
    </Dialog>
  );
}
