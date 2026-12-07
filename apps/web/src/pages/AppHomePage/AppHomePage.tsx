import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useCurrentUser } from '../../api/auth';
import { findChannel, useChannelTree } from '../../api/channels';
import { ApiError } from '../../api/errors';
import { useGuilds, type Guild } from '../../api/guilds';
import {
  inviteLink,
  inviteTokenParam,
  useCreateInvitation,
  withInviteToken,
  type CreatedInvitation,
} from '../../api/invitations';
import { Alert, type AlertVariant } from '../../components/Alert/Alert';
import { ChannelChat } from '../../components/ChannelChat/ChannelChat';
import { ChannelSidebar } from '../../components/ChannelSidebar/ChannelSidebar';
import { CreateGuildModal } from '../../components/CreateGuildModal/CreateGuildModal';
import { Header } from '../../components/Header/Header';
import { InviteModal } from '../../components/InviteModal/InviteModal';
import { routes } from '../../routes';
import styles from './AppHomePage.module.scss';

const noGuilds: Guild[] = [];

export function AppHomePage(): React.JSX.Element {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const inviteToken = searchParams.get(inviteTokenParam);
  const { data, error, isError } = useCurrentUser();
  const guildsQuery = useGuilds(Boolean(data));
  const unauthorized = error instanceof ApiError && error.status === 401;
  const guilds = guildsQuery.data ?? noGuilds;
  const [selectedGuildId, setSelectedGuildId] = useState('');
  const [selectedChannelId, setSelectedChannelId] = useState<string | null>(
    null,
  );
  const [creatingGuild, setCreatingGuild] = useState(false);
  const [notice, setNotice] = useState<{
    message: string;
    variant: AlertVariant;
  } | null>(null);
  const createInvitation = useCreateInvitation();
  const channelTree = useChannelTree(selectedGuildId);
  const selectedChannel = findChannel(channelTree.data, selectedChannelId);
  const dismissNotice = useCallback(() => setNotice(null), []);

  useEffect(() => {
    if (unauthorized) {
      void navigate(withInviteToken(routes.login, inviteToken), {
        replace: true,
      });
    }
  }, [inviteToken, navigate, unauthorized]);

  useEffect(() => {
    if (guilds.some((guild) => guild.id === selectedGuildId)) {
      return;
    }
    if (selectedGuildId !== '' || guilds.length === 0) {
      return;
    }
    setSelectedGuildId(guilds[0].id);
  }, [guilds, selectedGuildId]);

  function selectGuild(guildId: string): void {
    setSelectedGuildId(guildId);
    setSelectedChannelId(null);
  }

  function clearInvite(): void {
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete(inviteTokenParam);
        return next;
      },
      { replace: true },
    );
  }

  async function invitePeople(): Promise<void> {
    if (!selectedGuildId) {
      return;
    }
    let created: CreatedInvitation;
    try {
      created = await createInvitation.mutateAsync(selectedGuildId);
    } catch {
      setNotice({
        message: 'Invite link could not be created.',
        variant: 'danger',
      });
      return;
    }
    try {
      await navigator.clipboard.writeText(inviteLink(created.token));
      setNotice({ message: 'Invite link copied', variant: 'info' });
    } catch {
      setNotice({
        message: 'Invite link could not be copied.',
        variant: 'danger',
      });
    }
  }

  return (
    <div className={styles.page}>
      <Header
        guilds={guilds.map((guild) => ({
          id: guild.id,
          name: guild.name,
          iconUrl: guild.iconUrl,
        }))}
        selectedGuildId={selectedGuildId}
        onGuildChange={selectGuild}
        onCreateGuild={() => setCreatingGuild(true)}
        onInvite={() => {
          void invitePeople();
        }}
        invitePending={createInvitation.isPending}
        user={
          data
            ? { displayName: data.displayName, avatarUrl: data.avatarUrl }
            : undefined
        }
      />
      <CreateGuildModal
        open={creatingGuild}
        onClose={() => setCreatingGuild(false)}
        onCreated={(guild) => {
          selectGuild(guild.id);
          setCreatingGuild(false);
        }}
      />
      <InviteModal
        token={inviteToken}
        open={Boolean(data && inviteToken)}
        onClose={clearInvite}
        onAccepted={(guildId) => {
          selectGuild(guildId);
          clearInvite();
        }}
      />
      {notice ? (
        <Alert
          message={notice.message}
          variant={notice.variant}
          onDismiss={dismissNotice}
        />
      ) : null}
      <div className={styles.body}>
        {selectedGuildId ? (
          <ChannelSidebar
            guildId={selectedGuildId}
            selectedChannelId={selectedChannelId}
            onSelectChannel={setSelectedChannelId}
          />
        ) : null}
        <main
          className={[
            styles.content,
            selectedChannel?.type === 'text' ? styles.chatPane : '',
          ]
            .filter(Boolean)
            .join(' ')}
        >
          {isError && !unauthorized ? (
            <p role="alert">Guildcore could not be reached.</p>
          ) : guildsQuery.isError ? (
            <p role="alert">Guilds could not be loaded.</p>
          ) : selectedChannel?.type === 'text' ? (
            <ChannelChat channel={selectedChannel} />
          ) : selectedChannel?.type === 'voice' ? (
            <p>Voice channels have no chat.</p>
          ) : (
            <h1>{data ? `Signed in as ${data.displayName}` : 'Signing in'}</h1>
          )}
        </main>
      </div>
    </div>
  );
}
