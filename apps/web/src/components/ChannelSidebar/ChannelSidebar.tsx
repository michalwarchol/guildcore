import { useEffect, useId, useRef, useState } from 'react';
import {
  useChannelTree,
  useDeleteChannel,
  useMoveChannel,
  useReorderSections,
  type Channel,
} from '../../api/channels';
import { Button } from '../Button/Button';
import { CreateChannelModal } from '../CreateChannelModal/CreateChannelModal';
import { ChannelRow } from '../ChannelRow/ChannelRow';
import { Dialog } from '../Dialog/Dialog';
import { moveBefore } from './channel-order';
import {
  allowDrop,
  countChannels,
  onSectionKey,
  readDrag,
  writeDrag,
} from './ChannelSidebar.utils';
import { CreateSectionDialog } from './CreateSectionDialog';
import styles from './ChannelSidebar.module.scss';

type ChannelSidebarProps = {
  guildId: string;
};

export function ChannelSidebar({
  guildId,
}: ChannelSidebarProps): React.JSX.Element {
  const treeQuery = useChannelTree(guildId);
  const moveChannel = useMoveChannel(guildId);
  const deleteChannel = useDeleteChannel(guildId);
  const reorderSections = useReorderSections(guildId);
  const tree = treeQuery.data;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [menuChannelId, setMenuChannelId] = useState<string | null>(null);
  const [moveOpen, setMoveOpen] = useState(false);
  const [pendingRemove, setPendingRemove] = useState<Channel | null>(null);
  const [creatingSection, setCreatingSection] = useState(false);
  const [creatingChannel, setCreatingChannel] = useState(false);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const removeTitleId = useId();

  useEffect(() => {
    setSelectedId(null);
    setMenuChannelId(null);
    setMoveOpen(false);
    setPendingRemove(null);
    setCreatingSection(false);
    setCreatingChannel(false);
    setActionError(null);
  }, [guildId]);

  useEffect(() => {
    if (!menuChannelId) {
      return;
    }
    function onPointerDown(event: PointerEvent): void {
      if (menuRef.current?.contains(event.target as Node)) {
        return;
      }
      setMenuChannelId(null);
      setMoveOpen(false);
    }
    function onKeyDown(event: globalThis.KeyboardEvent): void {
      if (event.key === 'Escape') {
        setMenuChannelId(null);
        setMoveOpen(false);
      }
    }
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuChannelId]);

  function fail(): void {
    setActionError('That change could not be saved.');
  }

  function moveTo(channelId: string, sectionId: string | null): void {
    setActionError(null);
    moveChannel.mutate({ channelId, sectionId }, { onError: fail });
  }

  function reorder(sectionIds: string[]): void {
    setActionError(null);
    reorderSections.mutate(sectionIds, { onError: fail });
  }

  const canManage = tree?.canManage ?? false;
  const channelTotal = tree ? countChannels(tree) : 0;
  const sectionIds = tree?.sections.map((section) => section.id) ?? [];

  return (
    <div className={styles.sidebar} onDragEnd={() => setDropTarget(null)}>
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
          <section
            key={section.id}
            className={[
              styles.section,
              dropTarget === section.id ? styles.dropTarget : '',
            ]
              .filter(Boolean)
              .join(' ')}
            aria-labelledby={`section-${section.id}`}
            onDragOver={(event) =>
              allowDrop(event, canManage, section.id, setDropTarget)
            }
            onDrop={(event) => {
              setDropTarget(null);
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
                writeDrag(event, { kind: 'section', id: section.id })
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
            <ul className={styles.channels}>
              {section.channels.map((channel) => (
                <ChannelRow
                  key={channel.id}
                  channel={channel}
                  tree={tree}
                  canManage={canManage}
                  selected={selectedId === channel.id}
                  menuOpen={menuChannelId === channel.id}
                  moveOpen={moveOpen && menuChannelId === channel.id}
                  menuRef={menuChannelId === channel.id ? menuRef : undefined}
                  onSelect={() => setSelectedId(channel.id)}
                  onToggleMenu={() => {
                    setMoveOpen(false);
                    setMenuChannelId((current) =>
                      current === channel.id ? null : channel.id,
                    );
                  }}
                  onToggleMove={() => setMoveOpen((open) => !open)}
                  onMove={(sectionId) => {
                    setMenuChannelId(null);
                    setMoveOpen(false);
                    moveTo(channel.id, sectionId);
                  }}
                  onRemove={() => {
                    setMenuChannelId(null);
                    setMoveOpen(false);
                    setPendingRemove(channel);
                  }}
                  onDragStart={(event) =>
                    writeDrag(event, {
                      kind: 'channel',
                      id: channel.id,
                      sectionId: channel.sectionId,
                    })
                  }
                />
              ))}
            </ul>
          </section>
        ))}
        {tree &&
        (tree.channels.length > 0 ||
          (canManage && tree.sections.length > 0)) ? (
          <ul
            className={[
              styles.unsectioned,
              dropTarget === 'root' ? styles.dropTarget : '',
            ]
              .filter(Boolean)
              .join(' ')}
            aria-label="Channels without a section"
            onDragOver={(event) =>
              allowDrop(event, canManage, 'root', setDropTarget)
            }
            onDrop={(event) => {
              setDropTarget(null);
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
                tree={tree}
                canManage={canManage}
                selected={selectedId === channel.id}
                menuOpen={menuChannelId === channel.id}
                moveOpen={moveOpen && menuChannelId === channel.id}
                menuRef={menuChannelId === channel.id ? menuRef : undefined}
                onSelect={() => setSelectedId(channel.id)}
                onToggleMenu={() => {
                  setMoveOpen(false);
                  setMenuChannelId((current) =>
                    current === channel.id ? null : channel.id,
                  );
                }}
                onToggleMove={() => setMoveOpen((open) => !open)}
                onMove={(sectionId) => {
                  setMenuChannelId(null);
                  setMoveOpen(false);
                  moveTo(channel.id, sectionId);
                }}
                onRemove={() => {
                  setMenuChannelId(null);
                  setMoveOpen(false);
                  setPendingRemove(channel);
                }}
                onDragStart={(event) =>
                  writeDrag(event, {
                    kind: 'channel',
                    id: channel.id,
                    sectionId: channel.sectionId,
                  })
                }
              />
            ))}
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
                  if (selectedId === channelId) {
                    setSelectedId(null);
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
    </div>
  );
}
