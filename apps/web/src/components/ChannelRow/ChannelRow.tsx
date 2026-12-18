import { useEffect, useRef, useState, type DragEvent } from 'react';
import type { Channel } from '../../api/channels';
import { Icon } from '../Icons/Icon';
import { Icons } from '../Icons/Icons';
import { MenuButton } from '../MenuButton/MenuButton';
import styles from './ChannelRow.module.scss';

const MAX_NAME_LENGTH = 100;
const MAX_SHOWN_MENTIONS = 99;

export function mentionBadgeText(count: number): string {
  return count > MAX_SHOWN_MENTIONS ? `${MAX_SHOWN_MENTIONS}+` : String(count);
}

function mentionsLabel(count: number): string {
  return count === 1 ? '1 unread mention' : `${count} unread mentions`;
}

export type ChannelRowProps = {
  channel: Channel;
  canManage: boolean;
  selected: boolean;
  onSelect: () => void;
  onRename: (name: string) => void;
  onRemove: () => void;
  onDragStart: (event: DragEvent<HTMLLIElement>) => void;
  /** Unread messages that mention the reader; shown as a red badge. */
  mentionCount?: number;
  /** The channel has messages the reader has not seen; shown in bold. */
  unread?: boolean;
};

export function ChannelRow({
  channel,
  canManage,
  selected,
  onSelect,
  onRename,
  onRemove,
  onDragStart,
  mentionCount = 0,
  unread = false,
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
          className={[styles.channel, unread ? styles.unread : '']
            .filter(Boolean)
            .join(' ')}
          aria-current={selected ? 'true' : undefined}
          aria-label={`${channel.name}, ${channel.type} channel${
            unread ? ', unread messages' : ''
          }${mentionCount > 0 ? `, ${mentionsLabel(mentionCount)}` : ''}`}
          data-unread={unread ? 'true' : undefined}
          onClick={onSelect}
        >
          <Icon
            name={channel.type === 'voice' ? Icons.Microphone : Icons.Hash}
          />
          <span className={styles.emoji} aria-hidden="true">
            {channel.emoji}
          </span>
          <span className={styles.channelName}>{channel.name}</span>
          {mentionCount > 0 ? (
            <span
              className={styles.mentionBadge}
              data-testid="mention-badge"
              aria-hidden="true"
            >
              {mentionBadgeText(mentionCount)}
            </span>
          ) : null}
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
