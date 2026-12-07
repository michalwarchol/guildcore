import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import { fn } from 'storybook/test';
import {
  invitationPreviewQueryKey,
  type InvitationPreview,
} from '../../api/invitations';
import { Button } from '../Button/Button';
import { InviteModal } from './InviteModal';

const token = 'invite-token';

const invited: InvitationPreview = {
  guild: { id: 'ashen', name: 'Ashen Keep' },
  expiresAt: '2026-12-08T12:00:00.000Z',
  alreadyMember: false,
};

type PreviewState = 'invited' | 'member' | 'invalid' | 'loading';

function storyClient(state: PreviewState): QueryClient {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        staleTime: Infinity,
        refetchOnMount: false,
        refetchOnWindowFocus: false,
      },
    },
  });
  const queryKey = invitationPreviewQueryKey(token);
  if (state === 'invited' || state === 'member') {
    queryClient.setQueryData(queryKey, {
      ...invited,
      alreadyMember: state === 'member',
    });
    return queryClient;
  }

  const query = queryClient.getQueryCache().build(queryClient, { queryKey });
  query.setState(
    state === 'loading'
      ? {
          status: 'pending',
          fetchStatus: 'fetching',
          data: undefined,
          error: null,
        }
      : {
          status: 'error',
          fetchStatus: 'idle',
          data: undefined,
          error: new Error('Invitation not found'),
        },
  );
  return queryClient;
}

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') {
    return input;
  }
  if (input instanceof URL) {
    return input.href;
  }
  return input.url;
}

function SeededModal({
  state,
  ...props
}: React.ComponentProps<typeof InviteModal> & {
  state: PreviewState;
}): React.JSX.Element {
  const [client] = useState(() => storyClient(state));
  const restoreFetch = useState(() => {
    if (state !== 'loading' && state !== 'invalid') {
      return null;
    }
    const original = window.fetch.bind(window);
    window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
      if (!requestUrl(input).includes('/api/v1/invitations/')) {
        return original(input, init);
      }
      if (state === 'loading') {
        return new Promise(() => undefined);
      }
      return Promise.resolve(
        Response.json({ message: 'Invitation not found' }, { status: 404 }),
      );
    };
    return () => {
      window.fetch = original;
    };
  })[0];

  useEffect(() => {
    return () => {
      restoreFetch?.();
    };
  }, [restoreFetch]);

  return (
    <QueryClientProvider client={client}>
      <InviteModal {...props} />
    </QueryClientProvider>
  );
}

const meta = {
  title: 'Components/InviteModal',
  component: InviteModal,
  args: {
    token,
    open: true,
    onClose: fn(),
    onAccepted: fn(),
  },
  render: (args) => <SeededModal {...args} state="invited" />,
} satisfies Meta<typeof InviteModal>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Invited: Story = {};

export const AlreadyMember: Story = {
  render: (args) => <SeededModal {...args} state="member" />,
};

export const Unavailable: Story = {
  render: (args) => <SeededModal {...args} state="invalid" />,
};

export const Loading: Story = {
  render: (args) => <SeededModal {...args} state="loading" />,
};

export const ClosedUntilOpened: Story = {
  args: {
    open: false,
  },
  render: function ClosedUntilOpenedStory(args) {
    const [open, setOpen] = useState(args.open);
    return (
      <>
        <Button type="button" onClick={() => setOpen(true)}>
          Open invitation
        </Button>
        <SeededModal
          {...args}
          state="invited"
          open={open}
          onClose={() => setOpen(false)}
        />
      </>
    );
  },
};
