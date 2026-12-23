import {
  useChangeEmail,
  useChangeUsername,
  useDeleteAccount,
} from '../../api/users';
import type { AccountTabProps } from './AccountTab';

type AccountActions = Omit<
  AccountTabProps,
  'user' | 'ownedGuildNames' | 'guildsLoading' | 'integrations'
>;

export function useAccountActions(): AccountActions {
  const changeEmail = useChangeEmail();
  const changeUsername = useChangeUsername();
  const deleteAccount = useDeleteAccount();

  return {
    changingEmail: changeEmail.isPending,
    changingUsername: changeUsername.isPending,
    deletingAccount: deleteAccount.isPending,
    onDeleteAccount: deleteAccount.mutateAsync,
    onChangeEmail: async (values) => {
      await changeEmail.mutateAsync(values);
    },
    onChangeUsername: async (values) => {
      await changeUsername.mutateAsync(values);
    },
  };
}
