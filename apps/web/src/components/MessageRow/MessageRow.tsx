import { Avatar } from '../Avatar/Avatar';
import type { Message } from '../../api/messages';
import { MenuButton, type MenuOption } from '../MenuButton/MenuButton';
import { formatMessageTime } from './format-message-time';
import styles from './MessageRow.module.scss';

export type MessageRowProps = {
  message: Message;
  showAuthor: boolean;
  editing?: boolean;
  options?: MenuOption[];
};

export function MessageRow({
  message,
  showAuthor,
  editing = false,
  options,
}: MessageRowProps): React.JSX.Element {
  const time = formatMessageTime(message.createdAt);
  const deleted = message.deletedAt !== null;
  const text = deleted
    ? 'Message deleted'
    : message.parts.map((part) => part.text).join('');

  return (
    <article
      className={[
        styles.row,
        showAuthor ? styles.groupStart : '',
        message.pending ? styles.pending : '',
        editing ? styles.editing : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className={styles.layout}>
        <div className={styles.avatar}>
          {showAuthor ? (
            <Avatar
              name={message.author.displayName}
              src={message.author.avatarUrl}
              size="md"
              decorative
            />
          ) : null}
        </div>
        <div className={styles.content}>
          {showAuthor ? (
            <header className={styles.header}>
              <span className={styles.name}>{message.author.displayName}</span>
              <time className={styles.time} dateTime={message.createdAt}>
                {time}
              </time>
            </header>
          ) : null}
          <MessageBody
            deleted={deleted}
            edited={message.editedAt !== null}
            text={text}
          />
        </div>
      </div>
      {options && options.length > 0 ? (
        <div className={styles.actions}>
          <MenuButton
            label={`Actions for message from ${message.author.displayName}`}
            options={options}
          />
        </div>
      ) : null}
    </article>
  );
}

function MessageBody({
  deleted,
  edited,
  text,
}: {
  deleted: boolean;
  edited: boolean;
  text: string;
}): React.JSX.Element {
  return (
    <p className={deleted ? styles.deleted : styles.text}>
      {text}
      {edited && !deleted ? (
        <span className={styles.edited}>edited</span>
      ) : null}
    </p>
  );
}
