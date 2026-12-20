import { useId, useState } from 'react';
import { ApiError, FORM_MESSAGES } from '../../api/errors';
import { Button } from '../Button/Button';
import { Dialog } from '../Dialog/Dialog';
import { TextInput } from '../TextInput/TextInput';
import styles from './UnlinkSteamDialog.module.scss';

type UnlinkSteamDialogProps = {
  open: boolean;
  pending: boolean;
  onClose: () => void;
  /** Unlinks with the password; rejects with the API error. */
  onConfirm: (currentPassword: string) => Promise<void>;
};

export function UnlinkSteamDialog({
  open,
  pending,
  onClose,
  onConfirm,
}: UnlinkSteamDialogProps): React.JSX.Element {
  const titleId = useId();
  const descriptionId = useId();
  const passwordId = useId();
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);

  function close(): void {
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
      setPassword('');
    } catch (error) {
      if (error instanceof ApiError && error.fieldErrors.currentPassword) {
        setPasswordError('Current password is incorrect.');
        return;
      }
      if (error instanceof ApiError && error.status === 404) {
        setFormError('Steam is no longer connected to this account.');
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
      title="Disconnect Steam"
      titleId={titleId}
      describedBy={descriptionId}
    >
      <form
        className={styles.form}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <p id={descriptionId} className={styles.note}>
          You will no longer be able to sign in with Steam, and members will
          stop seeing your Steam account and games. You can connect it again
          later.
        </p>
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
            disabled={pending}
            aria-busy={pending}
          >
            Disconnect
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
