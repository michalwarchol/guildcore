import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useCurrentUser } from '../../api/auth';
import { ApiError } from '../../api/errors';
import { useGuilds, type Guild } from '../../api/guilds';
import { ChannelSidebar } from '../../components/ChannelSidebar/ChannelSidebar';
import { CreateGuildModal } from '../../components/CreateGuildModal/CreateGuildModal';
import { Header } from '../../components/Header/Header';
import { routes } from '../../routes';
import styles from './AppHomePage.module.scss';

const noGuilds: Guild[] = [];

export function AppHomePage(): React.JSX.Element {
  const navigate = useNavigate();
  const { data, error, isError } = useCurrentUser();
  const guildsQuery = useGuilds(Boolean(data));
  const unauthorized = error instanceof ApiError && error.status === 401;
  const guilds = guildsQuery.data ?? noGuilds;
  const [selectedGuildId, setSelectedGuildId] = useState('');
  const [creatingGuild, setCreatingGuild] = useState(false);

  useEffect(() => {
    if (unauthorized) {
      void navigate(routes.login, { replace: true });
    }
  }, [navigate, unauthorized]);

  useEffect(() => {
    if (guilds.some((guild) => guild.id === selectedGuildId)) {
      return;
    }
    if (selectedGuildId !== '' || guilds.length === 0) {
      return;
    }
    setSelectedGuildId(guilds[0].id);
  }, [guilds, selectedGuildId]);

  return (
    <div className={styles.page}>
      <Header
        guilds={guilds.map((guild) => ({
          id: guild.id,
          name: guild.name,
          iconUrl: guild.iconUrl,
        }))}
        selectedGuildId={selectedGuildId}
        onGuildChange={setSelectedGuildId}
        onCreateGuild={() => setCreatingGuild(true)}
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
          setSelectedGuildId(guild.id);
          setCreatingGuild(false);
        }}
      />
      <div className={styles.body}>
        {selectedGuildId ? <ChannelSidebar guildId={selectedGuildId} /> : null}
        <main className={styles.content}>
          {isError && !unauthorized ? (
            <p role="alert">Guildcore could not be reached.</p>
          ) : guildsQuery.isError ? (
            <p role="alert">Guilds could not be loaded.</p>
          ) : (
            <h1>{data ? `Signed in as ${data.displayName}` : 'Signing in'}</h1>
          )}
        </main>
      </div>
    </div>
  );
}
