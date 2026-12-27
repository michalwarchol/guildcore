import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useCurrentUser, useLogout } from '../../api/auth';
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
import type { AppNotification } from '../../api/notifications';
import { Alert, type AlertVariant } from '../../components/Alert/Alert';
import {
  ChannelChat,
  type JumpRequest,
} from '../../components/ChannelChat/ChannelChat';
import { ChannelSidebar } from '../../components/ChannelSidebar/ChannelSidebar';
import { CreateGuildModal } from '../../components/CreateGuildModal/CreateGuildModal';
import { Header } from '../../components/Header/Header';
import { GuildHome } from '../../components/GuildHome/GuildHome';
import { GuildSidebar } from '../../components/GuildSidebar/GuildSidebar';
import { InviteModal } from '../../components/InviteModal/InviteModal';
import { LoadingIndicator } from '../../components/LoadingIndicator/LoadingIndicator';
import { LiveVoiceBar } from '../../components/VoiceBar/LiveVoiceBar';
import { LiveNotificationsMenu } from '../../components/NotificationsMenu/LiveNotificationsMenu';
import { WelcomeHome } from '../../components/WelcomeHome/WelcomeHome';
import { useMentionsSocket } from '../../realtime/use-mentions-socket';
import { useReadStateSocket } from '../../realtime/use-read-state-socket';
import { useNotificationsSocket } from '../../realtime/use-notifications-socket';
import { guildParam, guildSettingsPath, routes } from '../../routes';
import styles from './AppHomePage.module.scss';

const noGuilds: Guild[] = [];

/**
 * Where a notification leads: a channel, opened once its guild is selected,
 * and optionally a message in it.
 */
type ChannelTarget = {
  guildId: string;
  channelId: string;
  jump: JumpRequest | null;
};

export function AppHomePage(): React.JSX.Element {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const inviteToken = searchParams.get(inviteTokenParam);
  const { data, error, isError } = useCurrentUser();
  const guildsQuery = useGuilds(Boolean(data));
  const unauthorized = error instanceof ApiError && error.status === 401;
  const guilds = guildsQuery.data ?? noGuilds;
  const primaryGuildId = data?.primaryGuildId;
  const [selectedGuildId, setSelectedGuildId] = useState('');
  const [selectedChannelId, setSelectedChannelId] = useState<string | null>(
    null,
  );
  const [creatingGuild, setCreatingGuild] = useState(false);
  const [target, setTarget] = useState<ChannelTarget | null>(null);
  const jumpKey = useRef(0);
  const [notice, setNotice] = useState<{
    message: string;
    variant: AlertVariant;
  } | null>(null);
  const createInvitation = useCreateInvitation();
  const logout = useLogout();
  const channelTree = useChannelTree(selectedGuildId);
  const selectedChannel = findChannel(channelTree.data, selectedChannelId);
  const selectedGuild = guilds.find((guild) => guild.id === selectedGuildId);
  // A chosen channel is unknown until its guild's channels arrive.
  const openingChannel = selectedChannelId !== null && channelTree.isPending;
  const dismissNotice = useCallback(() => setNotice(null), []);
  // Mention counts and notifications arrive on the user's own room.
  useMentionsSocket(Boolean(data));
  useNotificationsSocket(Boolean(data));
  // New messages in the open guild's channels arrive on its own room.
  useReadStateSocket(data ? selectedGuildId : '', data?.id);

  useEffect(() => {
    if (unauthorized) {
      void navigate(withInviteToken(routes.login, inviteToken), {
        replace: true,
      });
    }
  }, [inviteToken, navigate, unauthorized]);

  const selectGuild = useCallback(
    (guildId: string): void => {
      setSelectedGuildId(guildId);
      setSelectedChannelId(null);
      setSearchParams(
        (current) => {
          if (current.get(guildParam) === guildId) {
            return current;
          }
          const next = new URLSearchParams(current);
          next.set(guildParam, guildId);
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  useEffect(() => {
    const requestedGuildId = searchParams.get(guildParam) ?? '';
    if (guilds.length === 0) {
      if (selectedGuildId === '') {
        return;
      }
      setSelectedGuildId('');
      setSelectedChannelId(null);
      setSearchParams(
        (current) => {
          if (!current.has(guildParam)) {
            return current;
          }
          const next = new URLSearchParams(current);
          next.delete(guildParam);
          return next;
        },
        { replace: true },
      );
      return;
    }
    if (
      requestedGuildId &&
      guilds.some((guild) => guild.id === requestedGuildId)
    ) {
      if (selectedGuildId !== requestedGuildId) {
        setSelectedGuildId(requestedGuildId);
        setSelectedChannelId(null);
      }
      return;
    }
    if (guilds.some((guild) => guild.id === selectedGuildId)) {
      return;
    }
    const primary = guilds.find((guild) => guild.id === primaryGuildId);
    selectGuild((primary ?? guilds[0]).id);
  }, [
    guilds,
    primaryGuildId,
    searchParams,
    selectGuild,
    selectedGuildId,
    setSearchParams,
  ]);

  // Selecting a guild clears the channel, also when the URL catches up a
  // render later, so the target channel is opened once its guild is in place.
  useEffect(() => {
    if (
      target &&
      selectedGuildId === target.guildId &&
      selectedChannelId === null
    ) {
      setSelectedChannelId(target.channelId);
    }
  }, [target, selectedGuildId, selectedChannelId]);

  // A notification can point at a channel that has since been removed.
  const targetMissing =
    target !== null &&
    selectedGuildId === target.guildId &&
    channelTree.isSuccess &&
    findChannel(channelTree.data, target.channelId) === null;
  useEffect(() => {
    if (!targetMissing) {
      return;
    }
    setTarget(null);
    setSelectedChannelId(null);
    setNotice({
      message: 'That channel is no longer available.',
      variant: 'danger',
    });
  }, [targetMissing]);

  function selectChannel(channelId: string | null): void {
    setTarget(null);
    setSelectedChannelId(channelId);
  }

  /** Opens a channel of the current guild, at a message when one is given. */
  function openChannel(channelId: string, messageId?: string): void {
    selectChannel(channelId);
    if (messageId) {
      jumpKey.current += 1;
      setTarget({
        guildId: selectedGuildId,
        channelId,
        jump: { messageId, key: jumpKey.current },
      });
    }
  }

  function changeGuild(guildId: string): void {
    setTarget(null);
    selectGuild(guildId);
  }

  /**
   * Notifications are not tied to the open guild: switch to the guild, and
   * for an event, to its channel and message.
   */
  function openNotification(notification: AppNotification): void {
    if (!guilds.some((guild) => guild.id === notification.guildId)) {
      setNotice({
        message: 'You are no longer a member of that guild.',
        variant: 'danger',
      });
      return;
    }
    selectGuild(notification.guildId);
    if (notification.type !== 'event_updated' || !notification.channelId) {
      setTarget(null);
      return;
    }
    jumpKey.current += 1;
    setTarget({
      guildId: notification.guildId,
      channelId: notification.channelId,
      jump: notification.messageId
        ? { messageId: notification.messageId, key: jumpKey.current }
        : null,
    });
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
        onGuildChange={changeGuild}
        onCreateGuild={() => setCreatingGuild(true)}
        onInvite={() => {
          void invitePeople();
        }}
        invitePending={createInvitation.isPending}
        onOpenSettings={() => {
          if (selectedGuildId) {
            void navigate(guildSettingsPath(selectedGuildId));
          }
        }}
        onOpenUserSettings={() => {
          void navigate(routes.userSettings);
        }}
        notifications={
          data ? (
            <LiveNotificationsMenu
              enabled
              onOpenNotification={openNotification}
            />
          ) : null
        }
        onLogout={() => {
          logout.mutate(undefined, {
            onError: () =>
              setNotice({
                message: 'You could not be logged out. Try again.',
                variant: 'danger',
              }),
          });
        }}
        user={
          data
            ? {
                displayName: data.displayName,
                username: data.username,
                avatarUrl: data.avatarUrl,
              }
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
          setSelectedGuildId(guildId);
          setSelectedChannelId(null);
          setSearchParams(
            (current) => {
              const next = new URLSearchParams(current);
              next.set(guildParam, guildId);
              next.delete(inviteTokenParam);
              return next;
            },
            { replace: true },
          );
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
        <div className={styles.channelColumn}>
          {selectedGuildId ? (
            <ChannelSidebar
              guildId={selectedGuildId}
              selectedChannelId={selectedChannelId}
              onSelectChannel={selectChannel}
            />
          ) : null}
          <LiveVoiceBar />
        </div>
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
            <ChannelChat
              channel={selectedChannel}
              jumpRequest={
                target?.channelId === selectedChannel.id ? target.jump : null
              }
            />
          ) : data && guildsQuery.isSuccess && guilds.length === 0 ? (
            <WelcomeHome
              displayName={data.displayName}
              onCreateGuild={() => setCreatingGuild(true)}
            />
          ) : data && selectedGuild && !openingChannel ? (
            <GuildHome
              guild={selectedGuild}
              user={data}
              onOpenChannel={openChannel}
              onInvite={() => {
                void invitePeople();
              }}
              invitePending={createInvitation.isPending}
            />
          ) : (
            <p className={styles.loading}>
              <LoadingIndicator label="Loading your guilds" />
            </p>
          )}
        </main>
        {selectedGuildId ? <GuildSidebar guildId={selectedGuildId} /> : null}
      </div>
    </div>
  );
}
