export const routes = {
  home: '/',
  login: '/login',
  signup: '/signup',
  invite: '/invite/:code',
  app: '/app',
  guildSettings: '/app/guilds/:guildId/settings',
  userSettings: '/app/settings',
} as const;

export const guildParam = 'guild';

export function appGuildPath(guildId: string): string {
  const params = new URLSearchParams();
  params.set(guildParam, guildId);
  return `${routes.app}?${params.toString()}`;
}

export function guildSettingsPath(guildId: string): string {
  return `/app/guilds/${guildId}/settings`;
}
