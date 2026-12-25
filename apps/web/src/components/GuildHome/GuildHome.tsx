import type { UserProfile } from '../../api/auth';
import { useChannelTree, type Channel } from '../../api/channels';
import { dropEnded } from '../../api/event-cache';
import { useGuildEvents } from '../../api/events';
import { allMembers, useGuildMembers, type Guild } from '../../api/guilds';
import { useUnreadMentions } from '../../api/mentions';
import { useGuildReadState } from '../../api/read-state';
import { useGuildSteamActivity } from '../../api/steam';
import { useNow } from '../../events/use-now';
import { HallHeading } from '../HallHeading/HallHeading';
import { LoadingIndicator } from '../LoadingIndicator/LoadingIndicator';
import {
  greetingFor,
  groupByGame,
  missedChannels,
  textChannelsOf,
} from './GuildHome.utils';
import { GuildHomeView } from './GuildHomeView';
import { GuildSetup } from './GuildSetup';
import styles from './GuildHome.module.scss';

export type GuildHomeProps = {
  guild: Pick<Guild, 'id' | 'name' | 'iconUrl'>;
  user: Pick<UserProfile, 'id' | 'displayName'>;
  /** Opens a channel, at a message when one is given. */
  onOpenChannel: (channelId: string, messageId?: string) => void;
  onInvite: () => void;
  invitePending?: boolean;
};

/** What a guild shows while no channel is open. */
export function GuildHome(props: GuildHomeProps): React.JSX.Element {
  // Each guild starts afresh, so its entrance and dialogs are its own.
  return <GuildHall key={props.guild.id} {...props} />;
}

function GuildHall({
  guild,
  user,
  onOpenChannel,
  onInvite,
  invitePending = false,
}: GuildHomeProps): React.JSX.Element {
  const now = useNow();
  const tree = useChannelTree(guild.id);

  if (tree.isPending) {
    return <HallLoading />;
  }

  const channels = tree.data ? textChannelsOf(tree.data) : [];

  return (
    <div className={styles.hall}>
      <HallHeading
        title={guild.name}
        crestUrl={guild.iconUrl}
        subtitle={`${greetingFor(now)}, ${user.displayName}`}
      />
      {!tree.data ? (
        <p className={styles.note} role="alert">
          The guild hall could not be loaded.
        </p>
      ) : channels.length === 0 ? (
        <GuildSetup
          guildId={guild.id}
          canManage={tree.data.canManage}
          onInvite={onInvite}
          invitePending={invitePending}
        />
      ) : (
        <GuildActivity
          guildId={guild.id}
          channels={channels}
          currentUserId={user.id}
          now={now}
          onOpenChannel={onOpenChannel}
        />
      )}
    </div>
  );
}

function GuildActivity({
  guildId,
  channels,
  currentUserId,
  now,
  onOpenChannel,
}: {
  guildId: string;
  channels: Channel[];
  currentUserId: string;
  now: Date;
  onOpenChannel: GuildHomeProps['onOpenChannel'];
}): React.JSX.Element {
  // The page and the sidebars keep all of these current through their sockets.
  const events = useGuildEvents(guildId);
  const mentions = useUnreadMentions(guildId);
  const readState = useGuildReadState(guildId);
  const members = useGuildMembers(guildId);
  const steamActivity = useGuildSteamActivity(guildId);

  // Steam can be slow, so it is not waited for.
  if (events.isPending || mentions.isPending || readState.isPending) {
    return <HallLoading />;
  }

  return (
    <GuildHomeView
      guildId={guildId}
      currentUserId={currentUserId}
      now={now}
      channels={channels}
      events={dropEnded(events.data ?? [], now)}
      missed={missedChannels(channels, mentions.data, readState.data)}
      games={groupByGame(steamActivity.data, allMembers(members.data))}
      complete={Boolean(events.data && mentions.data && readState.data)}
      onOpenChannel={onOpenChannel}
    />
  );
}

function HallLoading(): React.JSX.Element {
  return (
    <p className={styles.loading}>
      <LoadingIndicator label="Loading the guild hall" />
    </p>
  );
}
