import { useMutation, useQueryClient } from '@tanstack/react-query';
import { currentUserQueryKey, request, type UserProfile } from './auth';

export interface UpdateProfileInput {
  displayName: string;
  avatar: File | null;
  clearAvatar: boolean;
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
