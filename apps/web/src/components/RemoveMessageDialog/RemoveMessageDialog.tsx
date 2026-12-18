import { useId } from 'react';
import { Button } from '../Button/Button';
import { Dialog } from '../Dialog/Dialog';
import styles from './RemoveMessageDialog.module.scss';

export type RemoveMessageDialogProps = {
  open: boolean;
  authorName: string;
  excerpt: string | null;
  pending?: boolean;
  error?: string | null;
  onCancel: () => void;
  onConfirm: () => void;
};

export function RemoveMessageDialog({
  open,
  authorName,
  excerpt,
  pending = false,
  error = null,
  onCancel,
  onConfirm,
}: RemoveMessageDialogProps): React.JSX.Element {
  const titleId = useId();
  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!pending) {
          onCancel();
        }
      }}
      title="Remove message"
      titleId={titleId}
    >
      <p className={styles.confirm}>
        {`Remove ${authorName}'s message? This cannot be undone.`}
      </p>
      {excerpt !== null ? (
        <blockquote className={styles.quote}>{excerpt}</blockquote>
      ) : null}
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
        <Button type="button" disabled={pending} onClick={onConfirm}>
          Remove
        </Button>
      </div>
    </Dialog>
  );
}
