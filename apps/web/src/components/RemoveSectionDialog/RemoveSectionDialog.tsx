import { useId } from 'react';
import { Button } from '../Button/Button';
import { Dialog } from '../Dialog/Dialog';
import styles from './RemoveSectionDialog.module.scss';

export type RemoveSectionDialogProps = {
  open: boolean;
  sectionName?: string;
  pending?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

/** Asks a manager to confirm removing a section; its channels stay. */
export function RemoveSectionDialog({
  open,
  sectionName,
  pending = false,
  onCancel,
  onConfirm,
}: RemoveSectionDialogProps): React.JSX.Element {
  const titleId = useId();
  return (
    <Dialog
      open={open}
      onClose={onCancel}
      title="Remove section"
      titleId={titleId}
    >
      <p className={styles.confirm}>
        Remove {sectionName}? Channels in this section will stay in the server,
        outside any section.
      </p>
      <div className={styles.actions}>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="button" disabled={pending} onClick={onConfirm}>
          Remove section
        </Button>
      </div>
    </Dialog>
  );
}
