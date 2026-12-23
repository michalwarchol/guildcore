import { useId, useState } from 'react';
import { ApiError, FORM_MESSAGES } from '../../api/errors';
import { Button } from '../Button/Button';
import { Dialog } from '../Dialog/Dialog';
import { TextInput } from '../TextInput/TextInput';
import styles from './DeleteAccountDialog.module.scss';

export type DeleteAccountDialogProps = {
  open: boolean;
  /** What the user has to type to confirm. */
  username: string;
  pending: boolean;
  onClose: () => void;
  /** Deletes with the password; rejects with the API error. */
  onConfirm: (currentPassword: string) => Promise<void>;
};

export function DeleteAccountDialog({
  open,
  username,
  pending,
  onClose,
  onConfirm,
}: DeleteAccountDialogProps): React.JSX.Element {
  const titleId = useId();
  const confirmId = useId();
  const passwordId = useId();
  const [confirmation, setConfirmation] = useState('');
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const confirmed = confirmation.trim().toLowerCase() === username;

  function close(): void {
    setConfirmation('');
    setPassword('');
    setPasswordError(undefined);
    setFormError(null);
    onClose();
  }

  async function submit(): Promise<void> {
    setPasswordError(undefined);
    setFormError(null);
    if (!password) {
      setPasswordError('Enter your current password.');
      return;
    }
    try {
      await onConfirm(password);
    } catch (error) {
      if (error instanceof ApiError && error.fieldErrors.currentPassword) {
        setPasswordError('Current password is incorrect.');
        return;
      }
      if (error instanceof ApiError && error.status === 409) {
        setFormError('Delete the guilds you own before deleting your account.');
        return;
      }
      setFormError(
        error instanceof ApiError && error.formMessage
          ? error.formMessage
          : FORM_MESSAGES.unreachable,
      );
    }
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      title="Delete your account"
      titleId={titleId}
    >
      <form
        className={styles.form}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <p className={styles.note}>
          Type <strong>{username}</strong> to confirm.
        </p>
        <TextInput
          id={confirmId}
          label="Username"
          autoComplete="off"
          value={confirmation}
          onChange={(event) => setConfirmation(event.target.value)}
        />
        <TextInput
          id={passwordId}
          label="Current password"
          type="password"
          autoComplete="current-password"
          value={password}
          error={passwordError}
          onChange={(event) => setPassword(event.target.value)}
        />
        {formError ? (
          <p className={styles.alert} role="alert">
            {formError}
          </p>
        ) : null}
        <div className={styles.actions}>
          <Button type="button" variant="outline" onClick={close}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="danger"
            disabled={!confirmed || pending}
            aria-busy={pending}
          >
            Delete my account
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
