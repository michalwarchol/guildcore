import { useEffect, useRef, useState, type DragEvent } from 'react';
import type { Channel } from '../../api/channels';
import { Icon } from '../Icons/Icon';
import { Icons } from '../Icons/Icons';
import { MenuButton } from '../MenuButton/MenuButton';
import styles from './ChannelRow.module.scss';

const MAX_NAME_LENGTH = 100;

export type ChannelRowProps = {
  channel: Channel;
  canManage: boolean;
  selected: boolean;
  onSelect: () => void;
  onRename: (name: string) => void;
  onRemove: () => void;
  onDragStart: (event: DragEvent<HTMLLIElement>) => void;
};

export function ChannelRow({
  channel,
  canManage,
  selected,
  onSelect,
  onRename,
  onRemove,
  onDragStart,
}: ChannelRowProps): React.JSX.Element {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(channel.name);
  const inputRef = useRef<HTMLInputElement>(null);
  const finishedRef = useRef(false);

  useEffect(() => {
    if (!editing) {
      return;
    }
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [editing]);

  function startEditing(): void {
    finishedRef.current = false;
    setDraft(channel.name);
    setEditing(true);
  }

  function finish(save: boolean): void {
    if (finishedRef.current) {
      return;
    }
    finishedRef.current = true;
    setEditing(false);
    const name = draft.trim();
    if (save && name !== '' && name !== channel.name) {
      onRename(name);
    }
  }

  return (
    <li
      className={[styles.row, canManage && !editing ? styles.draggable : '']
        .filter(Boolean)
        .join(' ')}
      draggable={canManage && !editing}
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
      {editing ? (
        <div className={styles.editing}>
          <Icon
            name={channel.type === 'voice' ? Icons.Microphone : Icons.Hash}
          />
          <span className={styles.emoji} aria-hidden="true">
            {channel.emoji}
          </span>
          <input
            ref={inputRef}
            className={styles.nameInput}
            aria-label="Channel name"
            maxLength={MAX_NAME_LENGTH}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                finish(true);
              } else if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                finish(false);
              }
            }}
            onBlur={() => finish(true)}
          />
        </div>
      ) : (
        <button
          type="button"
          className={styles.channel}
          aria-current={selected ? 'true' : undefined}
          aria-label={`${channel.name}, ${channel.type} channel`}
          onClick={onSelect}
        >
          <Icon
            name={channel.type === 'voice' ? Icons.Microphone : Icons.Hash}
          />
          <span className={styles.emoji} aria-hidden="true">
            {channel.emoji}
          </span>
          <span className={styles.channelName}>{channel.name}</span>
        </button>
      )}
      {canManage && !editing ? (
        <MenuButton
          label={`Actions for ${channel.name}`}
          options={[
            {
              id: 'rename',
              label: 'Rename',
              onClick: () => startEditing(),
            },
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
