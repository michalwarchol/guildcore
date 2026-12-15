import type { ReactNode } from 'react';
import {
  authorName,
  type AttachmentPart,
  type EventPart,
  type ImagePart,
  type Message,
} from '../../api/messages';
import type { MemberTier } from '../../api/guilds';
import { Avatar } from '../Avatar/Avatar';
import { EventCard } from '../EventCard/EventCard';
import { FileCard } from '../FileCard/FileCard';
import { Icon } from '../Icons/Icon';
import { Icons } from '../Icons/Icons';
import { MemberName } from '../MemberName/MemberName';
import { MenuButton, type MenuOption } from '../MenuButton/MenuButton';
import { formatMessageTime } from './format-message-time';
import { messageText } from './message-menu';
import {
  mentionLabel,
  splitMentions,
  type MentionMembers,
} from './mention-text';
import styles from './MessageRow.module.scss';

export type MessageRowProps = {
  message: Message;
  showAuthor: boolean;
  /** The author's tier in the guild; unknown for deleted users and former members. */
  authorTier?: MemberTier;
  editing?: boolean;
  /** Briefly marks the message the reader just jumped to. */
  highlighted?: boolean;
  options?: MenuOption[];
  /** Renders a live event card; without it the posted snapshot is shown. */
  renderEvent?: (part: EventPart, message: Message) => ReactNode;
  /** The reader: mentions of them are gold, of anyone else blue. */
  currentUserId?: string;
  /** Guild members by id, to name mentions. */
  mentionMembers?: MentionMembers;
};

export function MessageRow({
  message,
  showAuthor,
  authorTier,
  editing = false,
  highlighted = false,
  options,
  renderEvent,
  currentUserId,
  mentionMembers,
}: MessageRowProps): React.JSX.Element {
  const time = formatMessageTime(message.createdAt);
  const deleted = message.deletedAt !== null;
  const edited = message.editedAt !== null && !deleted;
  const pinned = message.pinnedAt !== null && !deleted;
  const text = messageText(message);
  const images = deleted
    ? []
    : message.parts.filter((part): part is ImagePart => part.type === 'image');
  const attachments = deleted
    ? []
    : message.parts.filter(
        (part): part is AttachmentPart => part.type === 'attachment',
      );
  const events = deleted
    ? []
    : message.parts.filter((part): part is EventPart => part.type === 'event');

  return (
    <article
      className={[
        styles.row,
        showAuthor ? styles.groupStart : '',
        message.pending ? styles.pending : '',
        editing ? styles.editing : '',
        highlighted ? styles.highlighted : '',
      ]
        .filter(Boolean)
        .join(' ')}
      data-message-id={message.id}
      // Focusable by script only, so a jump can move focus to the message.
      tabIndex={-1}
    >
      <div className={styles.layout}>
        <div className={styles.avatar}>
          {showAuthor ? (
            <Avatar
              name={authorName(message.author)}
              src={message.author?.avatarUrl ?? null}
              size="md"
              tier={authorTier}
              decorative
            />
          ) : null}
        </div>
        <div className={styles.content}>
          {showAuthor ? (
            <header className={styles.header}>
              <MemberName className={styles.name} tier={authorTier}>
                {authorName(message.author)}
              </MemberName>
              <time className={styles.time} dateTime={message.createdAt}>
                {time}
              </time>
              {pinned ? <PinnedMark /> : null}
            </header>
          ) : null}
          {deleted ? <p className={styles.deleted}>Message deleted</p> : null}
          {!deleted && text ? (
            <p className={styles.text}>
              <MessageText
                text={text}
                currentUserId={currentUserId}
                members={mentionMembers}
              />
              {edited ? <EditedMark /> : null}
            </p>
          ) : null}
          {images.length > 0 ? (
            <div className={styles.images}>
              {images.map((image, index) =>
                image.url ? (
                  <a
                    key={`image-${index}`}
                    className={styles.image}
                    href={image.url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <img
                      src={image.url}
                      alt={`Image ${index + 1} from ${authorName(message.author)}`}
                      loading="lazy"
                    />
                  </a>
                ) : (
                  <div
                    key={`pending-${index}`}
                    className={styles.imagePlaceholder}
                    role="img"
                    aria-label={`Uploading image ${index + 1}`}
                  />
                ),
              )}
            </div>
          ) : null}
          {attachments.length > 0 ? (
            <ul className={styles.attachments}>
              {attachments.map((attachment, index) => (
                <li key={`attachment-${index}`}>
                  <FileCard
                    name={attachment.filename}
                    size={attachment.size}
                    contentType={attachment.contentType}
                    href={attachment.url || undefined}
                  />
                </li>
              ))}
            </ul>
          ) : null}
          {events.map((part) => (
            <div key={part.eventId}>
              {renderEvent ? (
                renderEvent(part, message)
              ) : (
                <EventCard part={part} />
              )}
            </div>
          ))}
          {edited && !text ? <EditedMark /> : null}
          {pinned && !showAuthor ? <PinnedMark /> : null}
        </div>
      </div>
      {options && options.length > 0 ? (
        <div className={styles.actions}>
          <MenuButton
            label={`Actions for message from ${authorName(message.author)}`}
            options={options}
          />
        </div>
      ) : null}
    </article>
  );
}

function MessageText({
  text,
  currentUserId,
  members,
}: {
  text: string;
  currentUserId?: string;
  members?: MentionMembers;
}): React.JSX.Element {
  const self = currentUserId?.toLowerCase();
  return (
    <>
      {splitMentions(text).map((segment, index) =>
        segment.type === 'text' ? (
          segment.text
        ) : (
          <span
            key={`mention-${index}`}
            className={[
              styles.mention,
              segment.userId === self
                ? styles.mentionSelf
                : styles.mentionOther,
            ].join(' ')}
            data-mention={segment.userId === self ? 'self' : 'other'}
          >
            {mentionLabel(segment.userId, members)}
          </span>
        ),
      )}
    </>
  );
}

function PinnedMark(): React.JSX.Element {
  return (
    <span className={styles.pinned}>
      <Icon name={Icons.Pushpin} />
      Pinned
    </span>
  );
}

function EditedMark(): React.JSX.Element {
  return <span className={styles.edited}>edited</span>;
}
