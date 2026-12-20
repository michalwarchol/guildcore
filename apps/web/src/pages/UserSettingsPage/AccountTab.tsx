import { useId, useState } from 'react';
import type { UserProfile } from '../../api/auth';
import { ApiError, FORM_MESSAGES } from '../../api/errors';
import { useGuilds } from '../../api/guilds';
import {
  useChangeEmail,
  useChangeUsername,
  useDeleteAccount,
  type ConfirmedChange,
} from '../../api/users';
import { Button } from '../../components/Button/Button';
import { ConfirmedChangeForm } from '../../components/ConfirmedChangeForm/ConfirmedChangeForm';
import { Dialog } from '../../components/Dialog/Dialog';
import { TextInput } from '../../components/TextInput/TextInput';
import { changeEmailSchema, changeUsernameSchema } from '../../forms/schemas';
import { IntegrationsSection } from './IntegrationsSection';
import styles from './UserSettingsPage.module.scss';

export function AccountTab({ user }: { user: UserProfile }): React.JSX.Element {
  const emailTitleId = useId();
  const usernameTitleId = useId();
  const dangerTitleId = useId();
  const changeEmail = useChangeEmail();
  const changeUsername = useChangeUsername();
  const guildsQuery = useGuilds();
  const [deleting, setDeleting] = useState(false);
  const ownedGuilds =
    guildsQuery.data?.filter((guild) => guild.ownerId === user.id) ?? [];

  async function submitEmail(values: ConfirmedChange): Promise<void> {
    await changeEmail.mutateAsync(values);
  }

  async function submitUsername(values: ConfirmedChange): Promise<void> {
    await changeUsername.mutateAsync(values);
  }

  return (
    <>
      <section className={styles.section} aria-labelledby={emailTitleId}>
        <h2 id={emailTitleId}>Email</h2>
        <p className={styles.note}>You sign in with this address.</p>
        <ConfirmedChangeForm
          field="email"
          label="Email"
          type="email"
          autoComplete="email"
          currentValue={user.email}
          schema={changeEmailSchema}
          conflictMessage="This email is already registered."
          successMessage="Email changed."
          submitLabel="Change email"
          pending={changeEmail.isPending}
          onSubmit={submitEmail}
        />
      </section>
      <section className={styles.section} aria-labelledby={usernameTitleId}>
        <h2 id={usernameTitleId}>Username</h2>
        <ConfirmedChangeForm
          field="username"
          label="Username"
          autoComplete="username"
          hint="3–32 lowercase letters, numbers, or underscores."
          currentValue={user.username}
          schema={changeUsernameSchema}
          conflictMessage="This username is taken."
          successMessage="Username changed."
          submitLabel="Change username"
          pending={changeUsername.isPending}
          onSubmit={submitUsername}
        />
      </section>
      <IntegrationsSection />
      <section
        className={[styles.section, styles.danger].join(' ')}
        aria-labelledby={dangerTitleId}
      >
        <h2 id={dangerTitleId}>Delete account</h2>
        <p className={styles.note}>
          This signs you out everywhere and removes you from every guild.
          Messages and events you posted stay, shown as from a deleted user.
          This cannot be undone.
        </p>
        {ownedGuilds.length > 0 ? (
          <p className={styles.alert} role="status">
            {`You own ${ownedGuilds.map((guild) => guild.name).join(', ')}. Delete ${
              ownedGuilds.length === 1 ? 'that guild' : 'those guilds'
            } before deleting your account.`}
          </p>
        ) : null}
        <div>
          <Button
            type="button"
            variant="danger"
            disabled={ownedGuilds.length > 0 || guildsQuery.isPending}
            onClick={() => setDeleting(true)}
          >
            Delete account
          </Button>
        </div>
      </section>
      <DeleteAccountDialog
        open={deleting}
        username={user.username}
        onClose={() => setDeleting(false)}
      />
    </>
  );
}

type DeleteAccountDialogProps = {
  open: boolean;
  username: string;
  onClose: () => void;
};

function DeleteAccountDialog({
  open,
  username,
  onClose,
}: DeleteAccountDialogProps): React.JSX.Element {
  const titleId = useId();
  const confirmId = useId();
  const passwordId = useId();
  const deleteAccount = useDeleteAccount();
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

  function submit(): void {
    setPasswordError(undefined);
    setFormError(null);
    if (!password) {
      setPasswordError('Enter your current password.');
      return;
    }
    deleteAccount.mutate(password, {
      onError: (error) => {
        if (error instanceof ApiError && error.fieldErrors.currentPassword) {
          setPasswordError('Current password is incorrect.');
          return;
        }
        if (error instanceof ApiError && error.status === 409) {
          setFormError(
            'Delete the guilds you own before deleting your account.',
          );
          return;
        }
        setFormError(
          error instanceof ApiError && error.formMessage
            ? error.formMessage
            : FORM_MESSAGES.unreachable,
        );
      },
    });
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      title="Delete your account"
      titleId={titleId}
    >
      <form
        className={styles.dialogForm}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          submit();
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
        <div className={styles.confirmActions}>
          <Button type="button" variant="outline" onClick={close}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="danger"
            disabled={!confirmed || deleteAccount.isPending}
            aria-busy={deleteAccount.isPending}
          >
            Delete my account
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
