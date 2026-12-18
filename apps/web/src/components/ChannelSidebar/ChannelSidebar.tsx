import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type DragEvent,
} from 'react';
import {
  useChannelTree,
  useDeleteChannel,
  useDeleteSection,
  useMoveChannel,
  useRenameChannel,
  useReorderSections,
  type Channel,
  type ChannelSection,
} from '../../api/channels';
import { useUnreadMentions } from '../../api/mentions';
import { isChannelUnread, useGuildReadState } from '../../api/read-state';
import { Alert } from '../Alert/Alert';
import { Button } from '../Button/Button';
import { CreateChannelModal } from '../CreateChannelModal/CreateChannelModal';
import { ChannelRow } from '../ChannelRow/ChannelRow';
import { Dialog } from '../Dialog/Dialog';
import { Icon } from '../Icons/Icon';
import { Icons } from '../Icons/Icons';
import { moveBefore } from './channel-order';
import {
  allowDrop,
  countChannels,
  insertionFor,
  onSectionKey,
  readDrag,
  writeDrag,
  type DragPayload,
  type DropLine,
} from './ChannelSidebar.utils';
import { CreateSectionDialog } from './CreateSectionDialog';
import styles from './ChannelSidebar.module.scss';

type ChannelSidebarProps = {
  guildId: string;
  selectedChannelId: string | null;
  onSelectChannel: (channelId: string | null) => void;
};

function InsertLine(): React.JSX.Element {
  return <div className={styles.insertLine} aria-hidden="true" />;
}

export function ChannelSidebar({
  guildId,
  selectedChannelId,
  onSelectChannel,
}: ChannelSidebarProps): React.JSX.Element {
  const treeQuery = useChannelTree(guildId);
  const moveChannel = useMoveChannel(guildId);
  const renameChannel = useRenameChannel(guildId);
  const deleteChannel = useDeleteChannel(guildId);
  const deleteSection = useDeleteSection(guildId);
  const reorderSections = useReorderSections(guildId);
  const tree = treeQuery.data;
  const unreadMentions = useUnreadMentions(guildId);
  const mentionCounts = new Map(
    unreadMentions.data?.channels.map((entry) => [
      entry.channelId,
      entry.count,
    ]) ?? [],
  );
  const readState = useGuildReadState(guildId);
  const unreadChannels = new Set(
    readState.data?.channels
      .filter((entry) => isChannelUnread(entry))
      .map((entry) => entry.channelId) ?? [],
  );
  // The open channel is being read: it never shows as unread.
  const isUnread = (channelId: string): boolean =>
    channelId !== selectedChannelId && unreadChannels.has(channelId);
  const [menuSectionId, setMenuSectionId] = useState<string | null>(null);
  const [pendingRemove, setPendingRemove] = useState<Channel | null>(null);
  const [pendingRemoveSection, setPendingRemoveSection] =
    useState<ChannelSection | null>(null);
  const [creatingSection, setCreatingSection] = useState(false);
  const [creatingChannel, setCreatingChannel] = useState(false);
  const [drag, setDrag] = useState<DragPayload | null>(null);
  const [dropLine, setDropLine] = useState<DropLine | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const dismissNotice = useCallback(() => setNotice(null), []);
  const menuRef = useRef<HTMLDivElement>(null);
  const removeTitleId = useId();
  const removeSectionTitleId = useId();

  useEffect(() => {
    setMenuSectionId(null);
    setPendingRemove(null);
    setPendingRemoveSection(null);
    setCreatingSection(false);
    setCreatingChannel(false);
    setDrag(null);
    setDropLine(null);
    setActionError(null);
    setNotice(null);
  }, [guildId]);

  useEffect(() => {
    if (!menuSectionId) {
      return;
    }
    function onPointerDown(event: PointerEvent): void {
      if (menuRef.current?.contains(event.target as Node)) {
        return;
      }
      setMenuSectionId(null);
    }
    function onKeyDown(event: globalThis.KeyboardEvent): void {
      if (event.key === 'Escape') {
        setMenuSectionId(null);
      }
    }
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuSectionId]);

  function fail(): void {
    setActionError('That change could not be saved.');
  }

  function moveTo(channelId: string, sectionId: string | null): void {
    setActionError(null);
    moveChannel.mutate({ channelId, sectionId }, { onError: fail });
  }

  function rename(channelId: string, name: string): void {
    setActionError(null);
    renameChannel.mutate(
      { channelId, name },
      {
        onSuccess: () => setNotice(`Channel renamed to ${name}`),
        onError: fail,
      },
    );
  }

  function reorder(sectionIds: string[]): void {
    setActionError(null);
    reorderSections.mutate(sectionIds, { onError: fail });
  }

  function beginDrag(event: DragEvent, payload: DragPayload): void {
    setDrag(payload);
    writeDrag(event, payload);
  }

  function clearDrag(): void {
    setDrag(null);
    setDropLine(null);
  }

  const canManage = tree?.canManage ?? false;
  const channelTotal = tree ? countChannels(tree) : 0;
  const sectionIds = tree?.sections.map((section) => section.id) ?? [];

  function showDropLine(event: DragEvent, hoverId: string): void {
    if (!allowDrop(event, canManage)) {
      return;
    }
    setDropLine(insertionFor(drag, hoverId, sectionIds));
  }

  return (
    <div className={styles.sidebar} onDragEnd={clearDrag}>
      <nav className={styles.list} aria-label="Channels">
        {actionError ? (
          <p className={styles.alert} role="alert">
            {actionError}
          </p>
        ) : null}
        {treeQuery.isPending ? (
          <p className={styles.status}>Loading channels</p>
        ) : null}
        {treeQuery.isError ? (
          <p className={styles.alert} role="alert">
            Channels could not be loaded.
          </p>
        ) : null}
        {tree && channelTotal === 0 && tree.sections.length === 0 ? (
          <p className={styles.status}>No channels yet</p>
        ) : null}
        {tree?.sections.map((section) => (
          <div key={section.id}>
            {dropLine?.kind === 'section' &&
            dropLine.id === section.id &&
            dropLine.edge === 'before' ? (
              <InsertLine />
            ) : null}
            <section
              className={styles.section}
              aria-labelledby={`section-${section.id}`}
              onDragOver={(event) => showDropLine(event, section.id)}
              onDrop={(event) => {
                clearDrag();
                const payload = readDrag(event);
                if (!canManage || !payload) {
                  return;
                }
                if (payload.kind === 'section') {
                  const next = moveBefore(sectionIds, payload.id, section.id);
                  if (next) {
                    reorder(next);
                  }
                  return;
                }
                if (payload.sectionId !== section.id) {
                  moveTo(payload.id, section.id);
                }
              }}
            >
              <div className={styles.sectionHeading}>
                <h2
                  id={`section-${section.id}`}
                  className={[
                    styles.sectionHeader,
                    canManage ? styles.draggable : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  draggable={canManage}
                  tabIndex={canManage ? 0 : undefined}
                  onDragStart={(event) =>
                    beginDrag(event, { kind: 'section', id: section.id })
                  }
                  onKeyDown={(event) => {
                    if (!canManage) {
                      return;
                    }
                    onSectionKey(event, section.id, sectionIds, reorder);
                  }}
                >
                  {section.name}
                </h2>
                {canManage ? (
                  <div ref={menuSectionId === section.id ? menuRef : undefined}>
                    <button
                      type="button"
                      className={styles.menuButton}
                      aria-label={`Actions for ${section.name}`}
                      aria-haspopup="menu"
                      aria-expanded={menuSectionId === section.id}
                      onClick={() => {
                        setMenuSectionId((current) =>
                          current === section.id ? null : section.id,
                        );
                      }}
                    >
                      <Icon name={Icons.More} />
                    </button>
                    {menuSectionId === section.id ? (
                      <div className={styles.menu} role="menu">
                        <button
                          type="button"
                          className={[styles.menuItem, styles.danger].join(' ')}
                          role="menuitem"
                          onClick={() => {
                            setMenuSectionId(null);
                            setPendingRemoveSection(section);
                          }}
                        >
                          Remove
                        </button>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
              <ul className={styles.channels}>
                {section.channels.map((channel) => (
                  <ChannelRow
                    key={channel.id}
                    channel={channel}
                    canManage={canManage}
                    selected={selectedChannelId === channel.id}
                    mentionCount={mentionCounts.get(channel.id)}
                    unread={isUnread(channel.id)}
                    onSelect={() => onSelectChannel(channel.id)}
                    onRename={(name) => rename(channel.id, name)}
                    onRemove={() => setPendingRemove(channel)}
                    onDragStart={(event) =>
                      beginDrag(event, {
                        kind: 'channel',
                        id: channel.id,
                        sectionId: channel.sectionId,
                      })
                    }
                  />
                ))}
                {dropLine?.kind === 'channels' &&
                dropLine.sectionId === section.id ? (
                  <li className={styles.insertLine} aria-hidden="true" />
                ) : null}
              </ul>
            </section>
            {dropLine?.kind === 'section' &&
            dropLine.id === section.id &&
            dropLine.edge === 'after' ? (
              <InsertLine />
            ) : null}
          </div>
        ))}
        {tree &&
        (tree.channels.length > 0 ||
          (canManage && tree.sections.length > 0)) ? (
          <ul
            className={styles.unsectioned}
            aria-label="Channels without a section"
            onDragOver={(event) => showDropLine(event, 'root')}
            onDrop={(event) => {
              clearDrag();
              const payload = readDrag(event);
              if (
                !canManage ||
                payload?.kind !== 'channel' ||
                payload.sectionId === null
              ) {
                return;
              }
              moveTo(payload.id, null);
            }}
          >
            {tree.channels.map((channel) => (
              <ChannelRow
                key={channel.id}
                channel={channel}
                canManage={canManage}
                selected={selectedChannelId === channel.id}
                mentionCount={mentionCounts.get(channel.id)}
                unread={isUnread(channel.id)}
                onSelect={() => onSelectChannel(channel.id)}
                onRename={(name) => rename(channel.id, name)}
                onRemove={() => setPendingRemove(channel)}
                onDragStart={(event) =>
                  beginDrag(event, {
                    kind: 'channel',
                    id: channel.id,
                    sectionId: channel.sectionId,
                  })
                }
              />
            ))}
            {dropLine?.kind === 'channels' && dropLine.sectionId === null ? (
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
      {notice ? (
        <Alert message={notice} variant="info" onDismiss={dismissNotice} />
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
      <Dialog
        open={pendingRemove !== null}
        onClose={() => setPendingRemove(null)}
        title="Remove channel"
        titleId={removeTitleId}
      >
        <p className={styles.confirm}>
          Remove {pendingRemove?.name}? This cannot be undone.
        </p>
        <div className={styles.confirmActions}>
          <Button
            type="button"
            variant="outline"
            onClick={() => setPendingRemove(null)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={deleteChannel.isPending}
            onClick={() => {
              if (!pendingRemove) {
                return;
              }
              const channelId = pendingRemove.id;
              setActionError(null);
              deleteChannel.mutate(channelId, {
                onSuccess: () => {
                  setPendingRemove(null);
                  if (selectedChannelId === channelId) {
                    onSelectChannel(null);
                  }
                },
                onError: fail,
              });
            }}
          >
            Remove channel
          </Button>
        </div>
      </Dialog>
      <Dialog
        open={pendingRemoveSection !== null}
        onClose={() => setPendingRemoveSection(null)}
        title="Remove section"
        titleId={removeSectionTitleId}
      >
        <p className={styles.confirm}>
          Remove {pendingRemoveSection?.name}? Channels in this section will
          stay in the server, outside any section.
        </p>
        <div className={styles.confirmActions}>
          <Button
            type="button"
            variant="outline"
            onClick={() => setPendingRemoveSection(null)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={deleteSection.isPending}
            onClick={() => {
              if (!pendingRemoveSection) {
                return;
              }
              setActionError(null);
              deleteSection.mutate(pendingRemoveSection.id, {
                onSuccess: () => setPendingRemoveSection(null),
                onError: fail,
              });
            }}
          >
            Remove section
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
