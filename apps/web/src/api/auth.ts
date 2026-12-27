import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { routes } from '../routes';
import { leaveVoice } from '../voice/voice-session';
import { ApiError, FORM_MESSAGES, parseNestError } from './errors';

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';
export const currentUserQueryKey = ['users', 'me'] as const;

export interface UserProfile {
  id: string;
  username: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  /** The guild that opens by default; null when none is set. */
  primaryGuildId: string | null;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface RegisterInput {
  email: string;
  username: string;
  password: string;
  displayName?: string;
}

function fetchCurrentUser(): Promise<UserProfile> {
  return request<UserProfile>('/api/v1/users/me');
}

export function useCurrentUser() {
  return useQuery({
    queryKey: currentUserQueryKey,
    queryFn: fetchCurrentUser,
    staleTime: 30_000,
  });
}

/**
 * Reloads the user after they join or lose a guild, since the API may have
 * set or cleared their primary guild.
 */
export function refreshCurrentUser(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({
    queryKey: currentUserQueryKey,
    exact: true,
  });
}

/** Loads the user of a session that started without a page load. */
export async function loadCurrentUser(queryClient: QueryClient): Promise<void> {
  await queryClient.fetchQuery({
    queryKey: currentUserQueryKey,
    queryFn: fetchCurrentUser,
  });
}

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: LoginInput) =>
      request<UserProfile>('/api/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email: normalizeEmail(input.email),
          password: input.password,
        }),
      }),
    onSuccess: (user) => {
      queryClient.setQueryData(currentUserQueryKey, user);
    },
  });
}

export function useRegister() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: RegisterInput) => {
      const displayName = input.displayName?.trim();
      return request<UserProfile>('/api/v1/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          email: normalizeEmail(input.email),
          username: normalizeUsername(input.username),
          password: input.password,
          ...(displayName ? { displayName } : {}),
        }),
      });
    },
    onSuccess: (user) => {
      queryClient.setQueryData(currentUserQueryKey, user);
    },
  });
}

export interface ChangePasswordInput {
  currentPassword: string;
  newPassword: string;
}

export function useChangePassword() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ChangePasswordInput) =>
      request<void>('/api/v1/auth/password', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: () => {
      // Other sessions were revoked and a password_change event was recorded.
      void queryClient.invalidateQueries({ queryKey: ['auth'] });
    },
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: async () => {
      try {
        await request<void>('/api/v1/auth/logout', { method: 'POST' });
      } catch (error) {
        // An expired session is already signed out.
        if (!(error instanceof ApiError && error.status === 401)) {
          throw error;
        }
      }
    },
    onSuccess: async () => {
      leaveVoice();
      await navigate(routes.login, { replace: true });
      queryClient.clear();
    },
  });
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function normalizeUsername(username: string): string {
  return username.trim().toLowerCase();
}

const CSRF_COOKIE = 'guildcore.csrf';

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set('Accept', 'application/json');
  if (init?.body && !(init.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  const method = (init?.method ?? 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
    const csrf = readCookie(CSRF_COOKIE);
    if (csrf) {
      headers.set('X-CSRF-Token', csrf);
    }
  }

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...init,
      credentials: 'include',
      headers,
    });
  } catch {
    throw unreachable();
  }

  if (!response.ok) {
    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      throw unreachable(response.status);
    }
    throw parseNestError(response.status, body);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

function unreachable(status = 0): ApiError {
  return parseNestError(status, { message: FORM_MESSAGES.unreachable });
}

function readCookie(name: string): string | undefined {
  const parts = document.cookie.split(';');
  for (const part of parts) {
    const separator = part.indexOf('=');
    if (separator === -1) {
      continue;
    }
    const key = part.slice(0, separator).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(separator + 1).trim());
    }
  }
  return undefined;
}
