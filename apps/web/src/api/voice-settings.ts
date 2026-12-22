import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { applyVoiceSettings } from '../voice/voice-session';
import type { VoiceSettings } from '../voice/voice-settings';
import { request } from './auth';

export const voiceSettingsQueryKey = ['voice', 'settings'] as const;

export function useVoiceSettings() {
  return useQuery({
    queryKey: voiceSettingsQueryKey,
    queryFn: () => request<VoiceSettings>('/api/v1/voice/settings'),
    staleTime: 30_000,
  });
}

/** Shows the change at once; a call in progress follows once it is saved. */
export function useSaveVoiceSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: voiceSettingsQueryKey,
    // One at a time, so the last choice is also the last one stored.
    scope: { id: 'voice-settings' },
    mutationFn: (settings: VoiceSettings) =>
      request<VoiceSettings>('/api/v1/voice/settings', {
        method: 'PUT',
        body: JSON.stringify(settings),
      }),
    onMutate: async (settings) => {
      await queryClient.cancelQueries({ queryKey: voiceSettingsQueryKey });
      const previous = queryClient.getQueryData<VoiceSettings>(
        voiceSettingsQueryKey,
      );
      queryClient.setQueryData(voiceSettingsQueryKey, settings);
      return { previous };
    },
    onSuccess: (saved) => {
      void applyVoiceSettings(saved);
      // A newer choice that is still waiting is already on screen.
      if (
        queryClient.isMutating({ mutationKey: voiceSettingsQueryKey }) === 1
      ) {
        queryClient.setQueryData(voiceSettingsQueryKey, saved);
      }
    },
    onError: (_error, _settings, context) => {
      if (
        queryClient.isMutating({ mutationKey: voiceSettingsQueryKey }) === 1
      ) {
        queryClient.setQueryData(voiceSettingsQueryKey, context?.previous);
        void queryClient.invalidateQueries({ queryKey: voiceSettingsQueryKey });
      }
    },
  });
}
