import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useRef } from 'react';
import { fn } from 'storybook/test';
import { ApiError } from '../../api/errors';
import { GuildOverviewForm } from './GuildOverviewForm';

const portrait = 'https://i.pravatar.cc/150?img=12';

const meta = {
  title: 'Components/GuildOverviewForm',
  component: GuildOverviewForm,
  args: {
    name: 'Ashen Keep',
    description: 'A hold for the night watch.',
    iconUrl: portrait,
    canEdit: true,
    pending: false,
    onSubmit: fn(async () => undefined),
  },
} satisfies Meta<typeof GuildOverviewForm>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Filled: Story = {};

export const EmptyIcon: Story = {
  args: {
    iconUrl: null,
    description: '',
  },
};

export const PendingSave: Story = {
  args: {
    pending: true,
  },
};

export const FieldError: Story = {
  render: function FieldErrorStory(args) {
    const rootRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
      rootRef.current?.querySelector('form')?.requestSubmit();
    }, []);
    return (
      <div ref={rootRef}>
        <GuildOverviewForm
          {...args}
          onSubmit={async () => {
            throw new ApiError(400, { name: 'Enter a guild name.' }, null);
          }}
        />
      </div>
    );
  },
};
