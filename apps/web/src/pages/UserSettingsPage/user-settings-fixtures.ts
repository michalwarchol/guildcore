import type { UserProfile } from '../../api/auth';
import type { Guild } from '../../api/guilds';
import type { AuthActivity, SessionSummary } from '../../api/sessions';
import type { AccountTabProps } from './AccountTab';
import type { IntegrationsSectionProps } from './IntegrationsSection';

const ignore = (): void => undefined;
const succeed = (): Promise<void> => Promise.resolve();

export const storyUser: UserProfile = {
  id: 'user-1',
  username: 'rowan',
  email: 'rowan@example.com',
  displayName: 'Rowan Ash',
  avatarUrl: null,
  primaryGuildId: null,
};

export const storyGuilds: Guild[] = ['Ashen Keep', 'Northwatch'].map(
  (name, index) => ({
    id: `guild-${index + 1}`,
    name,
    description: null,
    iconUrl: null,
    ownerId: 'user-2',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }),
);

export const storySessions: SessionSummary[] = [
  {
    id: 'session-current',
    userAgent:
      'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
    ip: '203.0.113.7',
    createdAt: '2026-12-01T10:00:00.000Z',
    lastSeenAt: '2026-12-13T10:00:00.000Z',
    expiresAt: '2026-12-27T10:00:00.000Z',
    current: true,
  },
];

export const storyActivity: AuthActivity[] = [
  {
    id: 'event-1',
    action: 'login_success',
    ip: '203.0.113.7',
    createdAt: '2026-12-01T10:00:00.000Z',
  },
];

export const integrationsProps: IntegrationsSectionProps = {
  steam: { data: { linked: false }, loading: false, failed: false },
  notice: null,
  connecting: false,
  waitingForBrowser: false,
  savingVisibility: false,
  disconnecting: false,
  onDismissNotice: ignore,
  onConnect: ignore,
  onShowOnProfileChange: ignore,
  onDisconnect: succeed,
};

export const accountProps: AccountTabProps = {
  user: storyUser,
  ownedGuildNames: [],
  guildsLoading: false,
  integrations: integrationsProps,
  changingEmail: false,
  changingUsername: false,
  deletingAccount: false,
  onChangeEmail: succeed,
  onChangeUsername: succeed,
  onDeleteAccount: succeed,
};
