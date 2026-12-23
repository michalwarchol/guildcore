import { useEffect, useId, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useCurrentUser } from '../../api/auth';
import { ApiError } from '../../api/errors';
import { useDeleteGuild, useGuild, useUpdateGuild } from '../../api/guilds';
import {
  useGuildInvitations,
  useRevokeInvitation,
} from '../../api/invitations';
import { Button } from '../../components/Button/Button';
import { Dialog } from '../../components/Dialog/Dialog';
import {
  GuildOverviewForm,
  type GuildOverviewSubmit as OverviewSubmit,
} from '../../components/GuildOverviewForm/GuildOverviewForm';
import { IconButton } from '../../components/IconButton/IconButton';
import { Icons } from '../../components/Icons/Icons';
import { InvitationList } from '../../components/InvitationList/InvitationList';
import { LoadingIndicator } from '../../components/LoadingIndicator/LoadingIndicator';
import { appGuildPath, routes } from '../../routes';
import styles from './GuildSettingsPage.module.scss';

type GuildSettingsPageProps = {
  guildId?: string;
};

export function GuildSettingsPage({
  guildId: guildIdProp,
}: GuildSettingsPageProps): React.JSX.Element {
  const params = useParams();
  const guildId = guildIdProp ?? params.guildId ?? '';
  const navigate = useNavigate();
  const overviewTitleId = useId();
  const invitationsTitleId = useId();
  const dangerTitleId = useId();
  const deleteTitleId = useId();
  const userQuery = useCurrentUser();
  const guildQuery = useGuild(guildId);
  const invitationsQuery = useGuildInvitations(guildId);
  const updateGuild = useUpdateGuild(guildId);
  const deleteGuild = useDeleteGuild();
  const revokeInvitation = useRevokeInvitation(guildId);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [revokeFailedId, setRevokeFailedId] = useState<string | null>(null);
  const unauthorized =
    (userQuery.error instanceof ApiError && userQuery.error.status === 401) ||
    (guildQuery.error instanceof ApiError && guildQuery.error.status === 401);

  useEffect(() => {
    if (unauthorized) {
      void navigate(routes.login, { replace: true });
    }
  }, [navigate, unauthorized]);

  const guild = guildQuery.data;
  const user = userQuery.data;
  const canEdit = Boolean(user && guild && user.id === guild.ownerId);
  const loading = userQuery.isPending || guildQuery.isPending;
  const failed = !loading && (userQuery.isError || guildQuery.isError);

  async function saveOverview(values: OverviewSubmit): Promise<void> {
    await updateGuild.mutateAsync(values);
  }

  function revoke(invitationId: string): void {
    setRevokeFailedId(null);
    revokeInvitation.mutate(invitationId, {
      onError: () => setRevokeFailedId(invitationId),
    });
  }

  function confirmDelete(): void {
    if (!guild) {
      return;
    }
    setDeleteError(null);
    deleteGuild.mutate(guild.id, {
      onError: () => setDeleteError('This guild could not be deleted.'),
    });
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <IconButton
          icon={Icons.ArrowLeft}
          variant="outline"
          aria-label="Back"
          onClick={() => {
            void navigate(appGuildPath(guildId));
          }}
        />
        <h1>{guild ? `Settings of ${guild.name}` : 'Guild settings'}</h1>
      </header>
      <div className={styles.body}>
        {loading ? (
          <p className={styles.status}>
            <LoadingIndicator label="Loading settings" />
          </p>
        ) : null}
        {failed && !unauthorized ? (
          <p className={styles.alert} role="alert">
            Settings could not be loaded.
          </p>
        ) : null}
        {guild && user ? (
          <>
            <section
              className={styles.section}
              aria-labelledby={overviewTitleId}
            >
              <h2 id={overviewTitleId}>Overview</h2>
              {canEdit ? null : (
                <p className={styles.note}>
                  Only the owner can change these details.
                </p>
              )}
              <GuildOverviewForm
                name={guild.name}
                description={guild.description}
                iconUrl={guild.iconUrl}
                canEdit={canEdit}
                pending={updateGuild.isPending}
                onSubmit={saveOverview}
              />
            </section>
            <section
              className={styles.section}
              aria-labelledby={invitationsTitleId}
            >
              <h2 id={invitationsTitleId}>Invitations</h2>
              {invitationsQuery.isPending ? (
                <p className={styles.status}>
                  <LoadingIndicator label="Loading invitations" />
                </p>
              ) : null}
              {invitationsQuery.isError ? (
                <p className={styles.alert} role="alert">
                  Invitations could not be loaded.
                </p>
              ) : null}
              {invitationsQuery.data ? (
                <InvitationList
                  invitations={invitationsQuery.data}
                  currentUserId={user.id}
                  pendingId={
                    revokeInvitation.isPending
                      ? (revokeInvitation.variables ?? null)
                      : null
                  }
                  failedId={revokeFailedId}
                  onRevoke={revoke}
                />
              ) : null}
            </section>
            {canEdit ? (
              <section
                className={[styles.section, styles.danger].join(' ')}
                aria-labelledby={dangerTitleId}
              >
                <h2 id={dangerTitleId}>Danger zone</h2>
                <p className={styles.note}>
                  Deleting this guild removes its channels and messages.
                </p>
                {deleteError ? (
                  <p className={styles.alert} role="alert">
                    {deleteError}
                  </p>
                ) : null}
                <div>
                  <Button
                    type="button"
                    variant="danger"
                    onClick={() => {
                      setDeleteError(null);
                      setConfirmingDelete(true);
                    }}
                  >
                    Delete this guild
                  </Button>
                </div>
              </section>
            ) : null}
          </>
        ) : null}
      </div>
      <Dialog
        open={confirmingDelete}
        onClose={() => setConfirmingDelete(false)}
        title="Delete this guild"
        titleId={deleteTitleId}
      >
        <p className={styles.confirm}>
          Delete {guild?.name}? This removes the server, its channels, and its
          messages. This cannot be undone.
        </p>
        {deleteError ? (
          <p className={styles.alert} role="alert">
            {deleteError}
          </p>
        ) : null}
        <div className={styles.confirmActions}>
          <Button
            type="button"
            variant="outline"
            onClick={() => setConfirmingDelete(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="danger"
            disabled={deleteGuild.isPending}
            aria-busy={deleteGuild.isPending}
            onClick={confirmDelete}
          >
            Delete this guild
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
