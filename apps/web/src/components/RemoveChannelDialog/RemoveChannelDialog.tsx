import { useId } from 'react';
import { Button } from '../Button/Button';
import { Dialog } from '../Dialog/Dialog';
import styles from './RemoveChannelDialog.module.scss';

export type RemoveChannelDialogProps = {
  open: boolean;
  channelName?: string;
  pending?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

/** Asks a manager to confirm removing a channel for good. */
export function RemoveChannelDialog({
  open,
  channelName,
  pending = false,
  onCancel,
  onConfirm,
}: RemoveChannelDialogProps): React.JSX.Element {
  const titleId = useId();
  return (
    <Dialog
      open={open}
      onClose={onCancel}
      title="Remove channel"
      titleId={titleId}
    >
      <p className={styles.confirm}>
        Remove {channelName}? This cannot be undone.
      </p>
      <div className={styles.actions}>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="button" disabled={pending} onClick={onConfirm}>
          Remove channel
        </Button>
      </div>
    </Dialog>
  );
}
