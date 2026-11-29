import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { fn } from 'storybook/test';
import { Button } from '../Button/Button';
import { CreateGuildModal } from './CreateGuildModal';

const meta = {
  title: 'Components/CreateGuildModal',
  component: CreateGuildModal,
  args: {
    open: true,
    onClose: fn(),
    onCreated: fn(),
  },
} satisfies Meta<typeof CreateGuildModal>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Open: Story = {};

export const ClosedUntilOpened: Story = {
  args: {
    open: false,
  },
  render: function ClosedUntilOpenedStory(args) {
    const [open, setOpen] = useState(args.open);
    return (
      <>
        <Button type="button" onClick={() => setOpen(true)}>
          Create a guild
        </Button>
        <CreateGuildModal
          {...args}
          open={open}
          onClose={() => setOpen(false)}
        />
      </>
    );
  },
};
