import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { routes } from '../routes';
import { currentUserQueryKey, request, type UserProfile } from './auth';

export interface UpdateProfileInput {
  displayName: string;
  avatar: File | null;
  clearAvatar: boolean;
  /** Left out when unchanged. */
  primaryGuildId?: string;
}

export function useUpdateProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateProfileInput) => {
      const body = new FormData();
      body.set('displayName', input.displayName);
      if (input.avatar) {
        body.set('avatar', input.avatar);
      }
      if (input.clearAvatar) {
        body.set('clearAvatar', 'true');
      }
      if (input.primaryGuildId) {
        body.set('primaryGuildId', input.primaryGuildId);
      }
      return request<UserProfile>('/api/v1/users/me', {
        method: 'PATCH',
        body,
      });
    },
    onSuccess: (user) => {
      queryClient.setQueryData(currentUserQueryKey, user);
    },
  });
}

export interface ConfirmedChange {
  value: string;
  currentPassword: string;
}

function useIdentityChange(field: 'email' | 'username') {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ value, currentPassword }: ConfirmedChange) =>
      request<UserProfile>(`/api/v1/users/me/${field}`, {
        method: 'PATCH',
        body: JSON.stringify({ [field]: value, currentPassword }),
      }),
    onSuccess: (user) => {
      queryClient.setQueryData(currentUserQueryKey, user);
      void queryClient.invalidateQueries({ queryKey: ['auth', 'activity'] });
    },
  });
}

export function useChangeEmail() {
  return useIdentityChange('email');
}

export function useChangeUsername() {
  return useIdentityChange('username');
}

export function useDeleteAccount() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: (currentPassword: string) =>
      request<void>('/api/v1/users/me', {
        method: 'DELETE',
        body: JSON.stringify({ currentPassword }),
      }),
    onSuccess: async () => {
      await navigate(routes.login, { replace: true });
      queryClient.clear();
    },
  });
}
