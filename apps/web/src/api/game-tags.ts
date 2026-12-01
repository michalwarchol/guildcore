import { useQuery } from '@tanstack/react-query';
import { request } from './auth';

export interface GameTag {
  slug: string;
  name: string;
}

export const gameTagsQueryKey = ['game-tags'] as const;

export function useGameTags(enabled = true) {
  return useQuery({
    queryKey: gameTagsQueryKey,
    queryFn: () => request<GameTag[]>('/api/v1/game-tags'),
    enabled,
    retry: false,
  });
}
