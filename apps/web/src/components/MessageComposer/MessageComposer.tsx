import {
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from 'react';
import {
  ATTACHMENT_ACCEPT,
  IMAGE_ACCEPT,
  MESSAGE_TEXT_LIMIT,
  type MessageFiles,
} from '../../api/messages';
import { useObjectUrl } from '../../use-object-url';
import { FileCard } from '../FileCard/FileCard';
import { IconButton } from '../IconButton/IconButton';
import { Icons } from '../Icons/Icons';
import { Avatar } from '../Avatar/Avatar';
import { encodeMentions, mentionMembers } from '../MessageRow/mention-text';
import {
  addComposerFiles,
  inspectComposerFiles,
  splitComposerFiles,
  type ComposerFile,
  type ComposerFileKind,
} from './composer-files';
import {
  activeMentionQuery,
  insertMention,
  matchMembers,
  type MentionCandidate,
} from './mention-query';
import styles from './MessageComposer.module.scss';

export type MessageComposerProps = {
  channelName: string;
  sending?: boolean;
  error?: string | null;
  defaultText?: string;
  value?: string;
  onValueChange?: (value: string) => void;
  editing?: boolean;
  editingPreview?: string;
  onCancel?: () => void;
  /** Shows a "Create event" button that calls this. */
  onCreateEvent?: () => void;
  /**
   * Guild members to suggest after `@`. Picked or typed `@username` handles
   * of these members are sent as mentions.
   */
  members?: readonly MentionCandidate[];
  onSend: (text: string, files: MessageFiles) => void | Promise<void>;
};

const NO_MEMBERS: readonly MentionCandidate[] = [];

export function MessageComposer({
  channelName,
  sending = false,
  error = null,
  defaultText = '',
  value: controlledValue,
  onValueChange,
  editing = false,
  editingPreview,
  onCancel,
  onCreateEvent,
  members = NO_MEMBERS,
  onSend,
}: MessageComposerProps): React.JSX.Element {
  const fieldId = useId();
  const suggestionsId = useId();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const pendingCaret = useRef<number | null>(null);
  const [caret, setCaret] = useState<number | null>(null);
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const membersById = useMemo(() => mentionMembers(members), [members]);
  const imageInput = useRef<HTMLInputElement>(null);
  const attachmentInput = useRef<HTMLInputElement>(null);
  const [uncontrolledValue, setUncontrolledValue] = useState(defaultText);
  const [files, setFilesState] = useState<ComposerFile[]>([]);
  const filesRef = useRef(files);
  function setFiles(next: ComposerFile[]): void {
    filesRef.current = next;
    setFilesState(next);
  }
  const [fileError, setFileError] = useState<string | null>(null);
  const value = controlledValue ?? uncontrolledValue;
  function setValue(next: string): void {
    if (controlledValue !== undefined) {
      onValueChange?.(next);
      return;
    }
    setUncontrolledValue(next);
  }
  const attached = editing ? [] : files;
  const outgoing = encodeMentions(value.trim(), membersById);
  const tooLong = outgoing.length > MESSAGE_TEXT_LIMIT;
  const mentionQuery =
    caret !== null && members.length > 0
      ? activeMentionQuery(value, caret)
      : null;
  const suggestions =
    mentionQuery && mentionQuery.start !== dismissedAt
      ? matchMembers(members, mentionQuery.query)
      : [];
  const suggesting = suggestions.length > 0;
  const activeSuggestion = suggesting
    ? Math.min(activeIndex, suggestions.length - 1)
    : 0;

  useLayoutEffect(() => {
    const position = pendingCaret.current;
    const element = textareaRef.current;
    if (position === null || !element) {
      return;
    }
    pendingCaret.current = null;
    element.setSelectionRange(position, position);
    setCaret(position);
  }, [value]);

  function trackCaret(element: HTMLTextAreaElement): void {
    const position =
      element.selectionStart === element.selectionEnd
        ? element.selectionStart
        : null;
    if (position !== caret) {
      setActiveIndex(0);
    }
    setCaret(position);
  }

  function pickSuggestion(member: MentionCandidate): void {
    if (!mentionQuery) {
      return;
    }
    const next = insertMention(value, mentionQuery, member.username);
    pendingCaret.current = next.caret;
    setDismissedAt(null);
    setActiveIndex(0);
    setValue(next.text);
    textareaRef.current?.focus();
  }
  const hasContent = value.trim().length > 0 || attached.length > 0;
  const canSend = hasContent && !tooLong && !sending;

  async function submit(): Promise<void> {
    if (!canSend) {
      return;
    }
    try {
      await onSend(outgoing, splitComposerFiles(attached));
      if (!editing) {
        setValue('');
        setFiles([]);
        setFileError(null);
      }
    } catch {
      // Keep the draft and files so a failed send can be retried.
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>): void {
    if (suggesting && mentionQuery) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const step = event.key === 'ArrowDown' ? 1 : -1;
        setActiveIndex(
          (activeSuggestion + step + suggestions.length) % suggestions.length,
        );
        return;
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        // Picking a member must not send the message.
        event.preventDefault();
        pickSuggestion(suggestions[activeSuggestion]);
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setDismissedAt(mentionQuery.start);
        return;
      }
    }
    if (event.key !== 'Enter' || event.shiftKey) {
      return;
    }
    event.preventDefault();
    void submit();
  }

  function pick(kind: ComposerFileKind) {
    return async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
      const picked = Array.from(event.target.files ?? []);
      event.target.value = '';
      if (picked.length === 0) {
        return;
      }
      const inspected = await inspectComposerFiles(picked, kind);
      const result = addComposerFiles(filesRef.current, inspected, kind);
      setFiles(result.files);
      setFileError(result.error);
    };
  }

  function remove(id: string): void {
    setFiles(filesRef.current.filter((item) => item.id !== id));
    setFileError(null);
  }

  return (
    <form
      className={styles.composer}
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      {editing ? (
        <div className={styles.editing}>
          <p className={styles.editingLabel}>Editing</p>
          {editingPreview ? (
            <blockquote className={styles.editingQuote}>
              {editingPreview}
            </blockquote>
          ) : null}
        </div>
      ) : null}
      {attached.length > 0 ? (
        <ul className={styles.files} aria-label="Files to send">
          {attached.map((item) => (
            <li key={item.id}>
              <PendingFile
                item={item}
                disabled={sending}
                onRemove={() => remove(item.id)}
              />
            </li>
          ))}
        </ul>
      ) : null}
      <label className={styles.label} htmlFor={fieldId}>
        {editing
          ? `Edit message in #${channelName}`
          : `Message #${channelName}`}
      </label>
      <div className={styles.field}>
        {editing ? null : (
          <div className={styles.tools}>
            <IconButton
              icon={Icons.Image}
              variant="outline"
              aria-label="Add images"
              disabled={sending}
              onClick={() => imageInput.current?.click()}
            />
            <IconButton
              icon={Icons.Paperclip}
              variant="outline"
              aria-label="Attach files"
              disabled={sending}
              onClick={() => attachmentInput.current?.click()}
            />
            {onCreateEvent ? (
              <IconButton
                icon={Icons.Calendar}
                variant="outline"
                aria-label="Create event"
                disabled={sending}
                onClick={onCreateEvent}
              />
            ) : null}
            <input
              ref={imageInput}
              className={styles.fileInput}
              type="file"
              accept={IMAGE_ACCEPT}
              multiple
              tabIndex={-1}
              aria-label="Image files"
              onChange={(event) => void pick('image')(event)}
            />
            <input
              ref={attachmentInput}
              className={styles.fileInput}
              type="file"
              accept={ATTACHMENT_ACCEPT}
              multiple
              tabIndex={-1}
              aria-label="Attachment files"
              onChange={(event) => void pick('attachment')(event)}
            />
          </div>
        )}
        {suggesting ? (
          <ul
            id={suggestionsId}
            className={styles.suggestions}
            role="listbox"
            aria-label="Members to mention"
          >
            {suggestions.map((member, index) => (
              <li
                key={member.id}
                id={`${suggestionsId}-${member.id}`}
                role="option"
                aria-selected={index === activeSuggestion}
                className={[
                  styles.suggestion,
                  index === activeSuggestion ? styles.suggestionActive : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                // Keep focus in the field while picking with the pointer.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => pickSuggestion(member)}
              >
                <Avatar
                  name={member.displayName}
                  src={member.avatarUrl ?? null}
                  size="sm"
                  decorative
                />
                <span className={styles.suggestionName}>
                  {member.displayName}
                </span>
                <span className={styles.suggestionHandle}>
                  @{member.username}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
        <textarea
          ref={textareaRef}
          id={fieldId}
          className={[styles.input, tooLong ? styles.invalid : '']
            .filter(Boolean)
            .join(' ')}
          rows={1}
          value={value}
          aria-invalid={tooLong || error ? true : undefined}
          aria-autocomplete={members.length > 0 ? 'list' : undefined}
          aria-expanded={members.length > 0 ? suggesting : undefined}
          aria-controls={suggesting ? suggestionsId : undefined}
          aria-activedescendant={
            suggesting
              ? `${suggestionsId}-${suggestions[activeSuggestion].id}`
              : undefined
          }
          onChange={(event) => {
            setValue(event.target.value);
            trackCaret(event.target);
            if (
              dismissedAt !== null &&
              dismissedAt >= event.target.value.length
            ) {
              setDismissedAt(null);
            }
          }}
          onSelect={(event) => trackCaret(event.currentTarget)}
          onBlur={() => setCaret(null)}
          onKeyDown={onKeyDown}
        />
        <div className={styles.actions}>
          {editing && onCancel ? (
            <IconButton
              icon={Icons.Close}
              variant="outline"
              aria-label="Cancel"
              disabled={sending}
              onClick={onCancel}
            />
          ) : null}
          <IconButton
            type="submit"
            icon={Icons.Send}
            aria-label={editing ? 'Save' : 'Send'}
            disabled={!canSend}
          />
        </div>
      </div>
      {tooLong ? (
        <p className={styles.error} role="alert">
          Messages can be up to 2000 characters.
        </p>
      ) : null}
      {fileError && !editing ? (
        <p className={styles.error} role="alert">
          {fileError}
        </p>
      ) : null}
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}

function PendingFile({
  item,
  disabled,
  onRemove,
}: {
  item: ComposerFile;
  disabled: boolean;
  onRemove: () => void;
}): React.JSX.Element {
  const previewUrl = useObjectUrl(item.kind === 'image' ? item.file : null);
  return (
    <FileCard
      name={item.file.name}
      size={item.file.size}
      contentType={item.file.type}
      previewUrl={previewUrl}
      disabled={disabled}
      onRemove={onRemove}
    />
  );
}
