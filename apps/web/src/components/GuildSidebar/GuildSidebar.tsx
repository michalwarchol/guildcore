import { useCurrentUser } from '../../api/auth';
import { useGuildEventsSocket } from '../../realtime/use-guild-events';
import { EventSection } from '../EventSection/EventSection';
import { MembersSection } from '../MembersSection/MembersSection';
import styles from './GuildSidebar.module.scss';

export type GuildSidebarProps = {
  guildId: string;
};

/** The right-hand column of a guild: its members, then its upcoming events. */
export function GuildSidebar({
  guildId,
}: GuildSidebarProps): React.JSX.Element {
  const currentUser = useCurrentUser();
  useGuildEventsSocket(guildId);

  return (
    <aside className={styles.sidebar} aria-label="Guild">
      <div className={styles.members}>
        <MembersSection guildId={guildId} />
      </div>
      <div className={styles.events}>
        <EventSection guildId={guildId} currentUserId={currentUser.data?.id} />
      </div>
    </aside>
  );
}
