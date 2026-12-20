import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { request } from './auth';

export const sessionsQueryKey = ['auth', 'sessions'] as const;
export const activityQueryKey = ['auth', 'activity'] as const;

export interface SessionSummary {
  id: string;
  userAgent: string | null;
  ip: string | null;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  current: boolean;
}

export type AuthActivityAction =
  | 'register'
  | 'login_success'
  | 'login_failure'
  | 'logout'
  | 'profile_update'
  | 'password_change'
  | 'session_revoke'
  | 'email_change'
  | 'username_change'
  | 'account_delete'
  | 'steam_link'
  | 'steam_unlink'
  | 'steam_login';

export interface AuthActivity {
  id: string;
  action: AuthActivityAction;
  ip: string | null;
  createdAt: string;
}

export function useSessions() {
  return useQuery({
    queryKey: sessionsQueryKey,
    queryFn: () => request<SessionSummary[]>('/api/v1/auth/sessions'),
  });
}

export function useAuthActivity() {
  return useQuery({
    queryKey: activityQueryKey,
    queryFn: () => request<AuthActivity[]>('/api/v1/auth/activity'),
  });
}

export function useRevokeSession() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (sessionId: string) =>
      request<void>(`/api/v1/auth/sessions/${sessionId}`, {
        method: 'DELETE',
      }),
    onSuccess: (_result, sessionId) => {
      queryClient.setQueryData<SessionSummary[]>(sessionsQueryKey, (current) =>
        current?.filter((session) => session.id !== sessionId),
      );
      void queryClient.invalidateQueries({ queryKey: activityQueryKey });
    },
  });
}

export function useRevokeOtherSessions() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      request<void>('/api/v1/auth/sessions', { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.setQueryData<SessionSummary[]>(sessionsQueryKey, (current) =>
        current?.filter((session) => session.current),
      );
      void queryClient.invalidateQueries({ queryKey: activityQueryKey });
    },
  });
}
