import { useState } from 'react';
import { useChangePassword } from '../../api/auth';
import { useRevokeOtherSessions, useRevokeSession } from '../../api/sessions';
import type { SecurityTabProps } from './SecurityTab';

type SecurityActions = Omit<SecurityTabProps, 'sessions' | 'activity'>;

export function useSecurityActions(): SecurityActions {
  const changePassword = useChangePassword();
  const revokeSession = useRevokeSession();
  const revokeOthers = useRevokeOtherSessions();
  const [revokeFailedId, setRevokeFailedId] = useState<string | null>(null);
  const [revokeOthersFailed, setRevokeOthersFailed] = useState(false);

  return {
    changingPassword: changePassword.isPending,
    revokingId: revokeSession.isPending ? revokeSession.variables : null,
    revokeFailedId,
    revokingOthers: revokeOthers.isPending,
    revokeOthersFailed,
    onChangePassword: changePassword.mutateAsync,
    onRevoke: (sessionId) => {
      setRevokeFailedId(null);
      revokeSession.mutate(sessionId, {
        onError: () => setRevokeFailedId(sessionId),
      });
    },
    onRevokeOthers: () => {
      setRevokeOthersFailed(false);
      revokeOthers.mutate(undefined, {
        onError: () => setRevokeOthersFailed(true),
      });
    },
  };
}
