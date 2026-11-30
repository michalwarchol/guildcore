import type { DragEvent, Ref } from 'react';
import type { Channel, ChannelTree } from '../../api/channels';
import { moveTargets } from '../ChannelSidebar/ChannelSidebar.utils';
import { Icon } from '../Icons/Icon';
import { Icons } from '../Icons/Icons';
import styles from './ChannelRow.module.scss';

export type ChannelRowProps = {
  channel: Channel;
  tree: ChannelTree;
  canManage: boolean;
  selected: boolean;
  menuOpen: boolean;
  moveOpen: boolean;
  menuRef?: Ref<HTMLDivElement>;
  onSelect: () => void;
  onToggleMenu: () => void;
  onToggleMove: () => void;
  onMove: (sectionId: string | null) => void;
  onRemove: () => void;
  onDragStart: (event: DragEvent<HTMLLIElement>) => void;
};

export function ChannelRow({
  channel,
  tree,
  canManage,
  selected,
  menuOpen,
  moveOpen,
  menuRef,
  onSelect,
  onToggleMenu,
  onToggleMove,
  onMove,
  onRemove,
  onDragStart,
}: ChannelRowProps): React.JSX.Element {
  const targets = moveTargets(channel, tree);
  return (
    <li
      className={[styles.row, canManage ? styles.draggable : '']
        .filter(Boolean)
        .join(' ')}
      draggable={canManage}
      onDragStart={(event) => {
        if (
          event.target instanceof Element &&
          event.target.closest('[aria-haspopup="menu"]')
        ) {
          event.preventDefault();
          return;
        }
        onDragStart(event);
      }}
    >
      <button
        type="button"
        className={styles.channel}
        aria-current={selected ? 'true' : undefined}
        aria-label={`${channel.name}, ${channel.type} channel`}
        onClick={onSelect}
      >
        <Icon name={channel.type === 'voice' ? Icons.Microphone : Icons.Hash} />
        <span className={styles.channelName}>{channel.name}</span>
      </button>
      {canManage ? (
        <div ref={menuRef}>
          <button
            type="button"
            className={styles.menuButton}
            aria-label={`Actions for ${channel.name}`}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={onToggleMenu}
          >
            <Icon name={Icons.More} />
          </button>
          {menuOpen ? (
            <div className={styles.menu} role="menu">
              <button
                type="button"
                className={styles.menuItem}
                role="menuitem"
                aria-expanded={moveOpen}
                disabled={targets.length === 0}
                onClick={onToggleMove}
              >
                Move to a section
              </button>
              {moveOpen ? (
                <div role="group" aria-label="Sections">
                  {targets.map((target) => (
                    <button
                      key={target.id ?? 'none'}
                      type="button"
                      className={styles.submenu}
                      role="menuitem"
                      onClick={() => onMove(target.id)}
                    >
                      {target.label}
                    </button>
                  ))}
                </div>
              ) : null}
              <button
                type="button"
                className={[styles.menuItem, styles.danger].join(' ')}
                role="menuitem"
                onClick={onRemove}
              >
                Remove
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}
