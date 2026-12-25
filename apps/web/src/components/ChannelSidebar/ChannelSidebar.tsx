import { Fragment, useState, type KeyboardEvent } from 'react';
import {
  useChannelTree,
  type Channel,
  type ChannelSection,
} from '../../api/channels';
import { joinVoiceChannel } from '../../api/voice';
import { Alert } from '../Alert/Alert';
import { Button } from '../Button/Button';
import { ChannelRow } from '../ChannelRow/ChannelRow';
import { CreateChannelModal } from '../CreateChannelModal/CreateChannelModal';
import { LoadingIndicator } from '../LoadingIndicator/LoadingIndicator';
import { RemoveChannelDialog } from '../RemoveChannelDialog/RemoveChannelDialog';
import { RemoveSectionDialog } from '../RemoveSectionDialog/RemoveSectionDialog';
import { SectionHeading } from '../SectionHeading/SectionHeading';
import { VoiceParticipantList } from '../VoiceParticipantList/VoiceParticipantList';
import {
  countChannels,
  onSectionKey,
  sectionLineEdge,
  showsChannelLine,
} from './ChannelSidebar.utils';
import { CreateSectionDialog } from './CreateSectionDialog';
import { useChannelBadges } from './use-channel-badges';
import { useSidebarActions } from './use-sidebar-actions';
import { useSidebarDrag } from './use-sidebar-drag';
import { useVoiceChannels } from './use-voice-channels';
import styles from './ChannelSidebar.module.scss';

type ChannelSidebarProps = {
  guildId: string;
  selectedChannelId: string | null;
  onSelectChannel: (channelId: string | null) => void;
};

function InsertLine(): React.JSX.Element {
  return <div className={styles.insertLine} aria-hidden="true" />;
}

/**
 * Keyed by guild, so switching guilds drops open menus, dialogs, drags,
 * messages and the callbacks of changes still saving for the previous guild.
 */
export function ChannelSidebar(props: ChannelSidebarProps): React.JSX.Element {
  return <GuildChannelSidebar key={props.guildId} {...props} />;
}

function GuildChannelSidebar({
  guildId,
  selectedChannelId,
  onSelectChannel,
}: ChannelSidebarProps): React.JSX.Element {
  const treeQuery = useChannelTree(guildId);
  const tree = treeQuery.data;
  const actions = useSidebarActions(guildId);
  const badges = useChannelBadges(guildId, selectedChannelId);
  const voice = useVoiceChannels(guildId);
  const canManage = tree?.canManage ?? false;
  const channelTotal = tree ? countChannels(tree) : 0;
  const sectionIds = tree?.sections.map((section) => section.id) ?? [];
  const drag = useSidebarDrag({
    canManage,
    sectionIds,
    moveTo: actions.moveTo,
    reorder: actions.reorder,
  });
  const [pendingRemove, setPendingRemove] = useState<Channel | null>(null);
  const [pendingRemoveSection, setPendingRemoveSection] =
    useState<ChannelSection | null>(null);
  const [creatingSection, setCreatingSection] = useState(false);
  const [creatingChannel, setCreatingChannel] = useState(false);

  function closeRemoveChannel(): void {
    setPendingRemove(null);
    actions.clearRemoveError();
  }

  function closeRemoveSection(): void {
    setPendingRemoveSection(null);
    actions.clearRemoveError();
  }

  function moveSectionWithKeys(
    event: KeyboardEvent<HTMLHeadingElement>,
    sectionId: string,
  ): void {
    if (!canManage) {
      return;
    }
    onSectionKey(event, sectionId, sectionIds, actions.reorder);
  }

  function renderChannel(channel: Channel): React.JSX.Element {
    const isVoice = channel.type === 'voice';
    const participants = isVoice ? voice.participantsOf(channel.id) : [];
    return (
      <Fragment key={channel.id}>
        <ChannelRow
          channel={channel}
          canManage={canManage}
          selected={
            channel.id ===
            (isVoice ? voice.currentChannelId : selectedChannelId)
          }
          mentionCount={badges.mentionCount(channel.id)}
          unread={badges.isUnread(channel.id)}
          onSelect={() => {
            // Joining a call leaves the open text channel where it is.
            if (isVoice) {
              void joinVoiceChannel(channel);
              return;
            }
            onSelectChannel(channel.id);
          }}
          onRename={(name) => actions.rename(channel.id, name)}
          onRemove={() => setPendingRemove(channel)}
          onDragStart={(event) =>
            drag.beginDrag(event, {
              kind: 'channel',
              id: channel.id,
              sectionId: channel.sectionId,
            })
          }
        />
        {participants.length > 0 ? (
          <li>
            <VoiceParticipantList
              channelName={channel.name}
              participants={participants}
              onDisconnect={(userId) => voice.disconnect(channel.id, userId)}
              onVolumeChange={voice.setVolume}
            />
          </li>
        ) : null}
      </Fragment>
    );
  }

  return (
    <div className={styles.sidebar} onDragEnd={drag.clearDrag}>
      <nav className={styles.list} aria-label="Channels">
        {actions.actionError ? (
          <p className={styles.alert} role="alert">
            {actions.actionError}
          </p>
        ) : null}
        {treeQuery.isPending ? (
          <p className={styles.status}>
            <LoadingIndicator label="Loading channels" />
          </p>
        ) : null}
        {treeQuery.isError ? (
          <p className={styles.alert} role="alert">
            Channels could not be loaded.
          </p>
        ) : null}
        {tree && channelTotal === 0 && tree.sections.length === 0 ? (
          <p className={styles.status}>No channels yet</p>
        ) : null}
        {tree?.sections.map((section) => {
          const edge = sectionLineEdge(drag.dropLine, section.id);
          return (
            <div key={section.id}>
              {edge === 'before' ? <InsertLine /> : null}
              <section
                className={styles.section}
                aria-labelledby={`section-${section.id}`}
                onDragOver={(event) => drag.showDropLine(event, section.id)}
                onDrop={(event) => drag.dropOnSection(event, section.id)}
              >
                <SectionHeading
                  id={`section-${section.id}`}
                  name={section.name}
                  canManage={canManage}
                  onDragStart={(event) =>
                    drag.beginDrag(event, { kind: 'section', id: section.id })
                  }
                  onKeyDown={(event) => moveSectionWithKeys(event, section.id)}
                  onRemove={() => setPendingRemoveSection(section)}
                />
                <ul className={styles.channels}>
                  {section.channels.map(renderChannel)}
                  {showsChannelLine(drag.dropLine, section.id) ? (
                    <li className={styles.insertLine} aria-hidden="true" />
                  ) : null}
                </ul>
              </section>
              {edge === 'after' ? <InsertLine /> : null}
            </div>
          );
        })}
        {tree &&
        (tree.channels.length > 0 ||
          (canManage && tree.sections.length > 0)) ? (
          <ul
            className={styles.unsectioned}
            aria-label="Channels without a section"
            onDragOver={(event) => drag.showDropLine(event, 'root')}
            onDrop={drag.dropOnRoot}
          >
            {tree.channels.map(renderChannel)}
            {showsChannelLine(drag.dropLine, null) ? (
              <li className={styles.insertLine} aria-hidden="true" />
            ) : null}
          </ul>
        ) : null}
      </nav>
      {canManage ? (
        <div className={styles.footer}>
          {channelTotal > 0 ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => setCreatingSection(true)}
            >
              New section
            </Button>
          ) : null}
          <Button
            type="button"
            variant="outline"
            onClick={() => setCreatingChannel(true)}
          >
            New channel
          </Button>
        </div>
      ) : null}
      {actions.notice ? (
        <Alert
          message={actions.notice}
          variant="info"
          onDismiss={actions.dismissNotice}
        />
      ) : null}
      {voice.error ? (
        <Alert
          message={voice.error}
          variant="danger"
          onDismiss={voice.dismissError}
        />
      ) : null}
      <CreateSectionDialog
        guildId={guildId}
        open={creatingSection}
        onClose={() => setCreatingSection(false)}
      />
      <CreateChannelModal
        guildId={guildId}
        open={creatingChannel}
        onClose={() => setCreatingChannel(false)}
      />
      <RemoveChannelDialog
        open={pendingRemove !== null}
        channelName={pendingRemove?.name}
        pending={actions.removingChannel}
        error={actions.removeError}
        onCancel={closeRemoveChannel}
        onConfirm={() => {
          if (!pendingRemove) {
            return;
          }
          const channelId = pendingRemove.id;
          actions.removeChannel(channelId, () => {
            closeRemoveChannel();
            if (selectedChannelId === channelId) {
              onSelectChannel(null);
            }
          });
        }}
      />
      <RemoveSectionDialog
        open={pendingRemoveSection !== null}
        sectionName={pendingRemoveSection?.name}
        pending={actions.removingSection}
        error={actions.removeError}
        onCancel={closeRemoveSection}
        onConfirm={() => {
          if (!pendingRemoveSection) {
            return;
          }
          actions.removeSection(pendingRemoveSection.id, closeRemoveSection);
        }}
      />
    </div>
  );
}
