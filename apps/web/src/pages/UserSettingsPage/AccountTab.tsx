import { useState } from 'react';
import type { UserProfile } from '../../api/auth';
import type { ConfirmedChange } from '../../api/users';
import { Button } from '../../components/Button/Button';
import { ConfirmedChangeForm } from '../../components/ConfirmedChangeForm/ConfirmedChangeForm';
import { DeleteAccountDialog } from '../../components/DeleteAccountDialog/DeleteAccountDialog';
import { SettingsSection } from '../../components/SettingsSection/SettingsSection';
import { changeEmailSchema, changeUsernameSchema } from '../../forms/schemas';
import {
  IntegrationsSection,
  type IntegrationsSectionProps,
} from './IntegrationsSection';
import styles from './UserSettingsPage.module.scss';

export type AccountTabProps = {
  user: UserProfile;
  /** Guilds that have to go before the account can be deleted. */
  ownedGuildNames: string[];
  guildsLoading: boolean;
  integrations: IntegrationsSectionProps;
  changingEmail: boolean;
  changingUsername: boolean;
  deletingAccount: boolean;
  onChangeEmail: (values: ConfirmedChange) => Promise<void>;
  onChangeUsername: (values: ConfirmedChange) => Promise<void>;
  onDeleteAccount: (currentPassword: string) => Promise<void>;
};

export function AccountTab({
  user,
  ownedGuildNames,
  guildsLoading,
  integrations,
  changingEmail,
  changingUsername,
  deletingAccount,
  onChangeEmail,
  onChangeUsername,
  onDeleteAccount,
}: AccountTabProps): React.JSX.Element {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const ownsGuilds = ownedGuildNames.length > 0;

  return (
    <>
      <SettingsSection title="Email">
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
          pending={changingEmail}
          onSubmit={onChangeEmail}
        />
      </SettingsSection>
      <SettingsSection title="Username">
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
          pending={changingUsername}
          onSubmit={onChangeUsername}
        />
      </SettingsSection>
      <IntegrationsSection {...integrations} />
      <SettingsSection title="Delete account" danger>
        <p className={styles.note}>
          This signs you out everywhere and removes you from every guild.
          Messages and events you posted stay, shown as from a deleted user.
          This cannot be undone.
        </p>
        {ownsGuilds ? (
          <p className={styles.alert} role="status">
            {`You own ${ownedGuildNames.join(', ')}. Delete ${
              ownedGuildNames.length === 1 ? 'that guild' : 'those guilds'
            } before deleting your account.`}
          </p>
        ) : null}
        <div>
          <Button
            type="button"
            variant="danger"
            disabled={ownsGuilds || guildsLoading}
            onClick={() => setConfirmingDelete(true)}
          >
            Delete account
          </Button>
        </div>
      </SettingsSection>
      <DeleteAccountDialog
        open={confirmingDelete}
        username={user.username}
        pending={deletingAccount}
        onClose={() => setConfirmingDelete(false)}
        onConfirm={onDeleteAccount}
      />
    </>
  );
}
