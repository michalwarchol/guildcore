import { useRef, useState } from 'react';
import { ApiError } from '../../api/errors';
import {
  chronologicalMessages,
  useMessages,
  useSendMessage,
} from '../../api/messages';
import { useChannelMessages } from '../../realtime/use-channel-messages';
import { MessageComposer } from '../MessageComposer/MessageComposer';
import { MessageList } from '../MessageList/MessageList';
import styles from './ChannelChat.module.scss';

export type ChannelChatProps = {
  channel: {
    id: string;
    name: string;
  };
};

export function ChannelChat({ channel }: ChannelChatProps): React.JSX.Element {
  const messagesQuery = useMessages(channel.id);
  const sendMessage = useSendMessage(channel.id);
  const subscribeError = useChannelMessages(channel.id);
  const [sendError, setSendError] = useState<string | null>(null);
  const retryId = useRef<string | null>(null);
  const messages = chronologicalMessages(messagesQuery.data?.pages ?? []);

  async function send(text: string): Promise<void> {
    const clientMessageId = retryId.current ?? crypto.randomUUID();
    retryId.current = clientMessageId;
    try {
      await sendMessage.mutateAsync({ text, clientMessageId });
      retryId.current = null;
      setSendError(null);
    } catch (error) {
      setSendError(sendFailureMessage(error));
      throw error;
    }
  }

  return (
    <section className={styles.chat} aria-label={`${channel.name} chat`}>
      <header className={styles.header}>
        <h1>#{channel.name}</h1>
      </header>
      {subscribeError ? (
        <p className={styles.alert} role="alert">
          {subscribeError}
        </p>
      ) : null}
      <div className={styles.transcript}>
        {messagesQuery.isPending ? (
          <p className={styles.status}>Loading messages</p>
        ) : null}
        {messagesQuery.isError ? (
          <p className={styles.alert} role="alert">
            Messages could not be loaded.
          </p>
        ) : null}
        {messagesQuery.isSuccess ? (
          <MessageList
            messages={messages}
            hasOlder={messagesQuery.hasNextPage}
            loadingOlder={messagesQuery.isFetchingNextPage}
            onLoadOlder={() => {
              void messagesQuery.fetchNextPage();
            }}
          />
        ) : null}
      </div>
      <MessageComposer
        channelName={channel.name}
        sending={sendMessage.isPending}
        error={sendError}
        onSend={send}
      />
    </section>
  );
}

function sendFailureMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 403) {
      return 'You cannot send messages in this channel.';
    }
    if (error.status === 429) {
      return 'Too many messages. Wait a moment and try again.';
    }
    if (error.status === 400 && error.formMessage) {
      return error.formMessage;
    }
  }
  return 'Message could not be sent.';
}
