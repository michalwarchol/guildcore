import type { DragEvent } from 'react';
import type { Channel } from '../../api/channels';
import { Icon } from '../Icons/Icon';
import { Icons } from '../Icons/Icons';
import { MenuButton } from '../MenuButton/MenuButton';
import styles from './ChannelRow.module.scss';

export type ChannelRowProps = {
  channel: Channel;
  canManage: boolean;
  selected: boolean;
  onSelect: () => void;
  onRemove: () => void;
  onDragStart: (event: DragEvent<HTMLLIElement>) => void;
};

export function ChannelRow({
  channel,
  canManage,
  selected,
  onSelect,
  onRemove,
  onDragStart,
}: ChannelRowProps): React.JSX.Element {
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
        <span className={styles.emoji} aria-hidden="true">
          {channel.emoji}
        </span>
        <span className={styles.channelName}>{channel.name}</span>
      </button>
      {canManage ? (
        <MenuButton
          label={`Actions for ${channel.name}`}
          options={[
            {
              id: 'remove',
              label: 'Remove',
              variant: 'danger',
              onClick: () => onRemove(),
            },
          ]}
        />
      ) : null}
    </li>
  );
}
