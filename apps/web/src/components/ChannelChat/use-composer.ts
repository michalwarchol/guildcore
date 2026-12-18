import { useRef, useState } from 'react';
import {
  useSendMessage,
  useUpdateMessage,
  type Message,
  type MessageFiles,
} from '../../api/messages';
import { useTypingEmitter } from '../../realtime/use-typing-emitter';
import type { MessageComposerProps } from '../MessageComposer/MessageComposer';
import { messageExcerpt, messageText } from '../MessageRow/message-menu';
import {
  decodeMentions,
  mentionsToPlain,
  type MentionMembers,
} from '../MessageRow/mention-text';
import { sendFailureMessage, updateFailureMessage } from './ChannelChat.utils';

type Editing = {
  id: string;
  /** The new message being written before the edit began. */
  previousDraft: string;
  originalText: string;
};

type ComposerStateProps = Pick<
  MessageComposerProps,
  | 'value'
  | 'onValueChange'
  | 'editing'
  | 'editingPreview'
  | 'sending'
  | 'error'
  | 'onCancel'
  | 'onSend'
>;

export type Composer = {
  composerProps: ComposerStateProps;
  editingMessageId: string | null;
  beginEdit: (message: Message) => void;
  /** Drops an edit of a message that was just removed. */
  forgetRemoved: (messageId: string) => void;
};

type Options = {
  channelId: string;
  membersById: MentionMembers;
  /** A new message lands at the end: called to follow it there. */
  onSending: () => void;
};

/** The draft of a new message, or of an edit of an existing one. */
export function useComposer({
  channelId,
  membersById,
  onSending,
}: Options): Composer {
  const sendMessage = useSendMessage(channelId);
  const updateMessage = useUpdateMessage(channelId);
  const typing = useTypingEmitter(channelId);
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState<Editing | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  // Kept across a failed send, so a retry is not posted twice.
  const retryId = useRef<string | null>(null);

  function changeDraft(text: string): void {
    setDraft(text);
    // Editing an old message is not "typing" a new one.
    if (!editing) {
      typing.update(text);
    }
  }

  function beginEdit(message: Message): void {
    typing.stop();
    setEditing((current) => ({
      id: message.id,
      previousDraft: current?.previousDraft ?? draft,
      originalText: mentionsToPlain(messageText(message), membersById),
    }));
    setDraft(decodeMentions(messageText(message), membersById));
    setSendError(null);
  }

  function cancelEdit(): void {
    setDraft(editing?.previousDraft ?? '');
    setEditing(null);
    setSendError(null);
  }

  function forgetRemoved(messageId: string): void {
    if (editing?.id === messageId) {
      setDraft(editing.previousDraft);
      setEditing(null);
    }
  }

  async function send(text: string, files: MessageFiles): Promise<void> {
    if (editing) {
      try {
        await updateMessage.mutateAsync({ messageId: editing.id, text });
        setDraft(editing.previousDraft);
        setEditing(null);
        setSendError(null);
      } catch (error) {
        setSendError(updateFailureMessage(error));
        throw error;
      }
      return;
    }
    const clientMessageId = retryId.current ?? crypto.randomUUID();
    retryId.current = clientMessageId;
    typing.stop();
    onSending();
    try {
      await sendMessage.mutateAsync({ text, clientMessageId, ...files });
      retryId.current = null;
      setSendError(null);
    } catch (error) {
      setSendError(sendFailureMessage(error));
      throw error;
    }
  }

  return {
    composerProps: {
      value: draft,
      onValueChange: changeDraft,
      editing: editing !== null,
      editingPreview: editing
        ? messageExcerpt(editing.originalText)
        : undefined,
      sending: sendMessage.isPending || updateMessage.isPending,
      error: sendError,
      onCancel: editing ? cancelEdit : undefined,
      onSend: send,
    },
    editingMessageId: editing?.id ?? null,
    beginEdit,
    forgetRemoved,
  };
}
