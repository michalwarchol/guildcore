import { Avatar } from '../Avatar/Avatar';
import type { Message } from '../../api/messages';
import { formatMessageTime } from './format-message-time';
import styles from './MessageRow.module.scss';

export type MessageRowProps = {
  message: Message;
  showAuthor: boolean;
};

export function MessageRow({
  message,
  showAuthor,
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
      ]
        .filter(Boolean)
        .join(' ')}
    >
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
