import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from '../Button/Button';
import { PreferenceField } from './PreferenceField';

const meta = {
  title: 'Components/PreferenceField',
  component: PreferenceField,
  args: {
    label: 'Push-to-talk key',
    description: 'Works while Guildcore is focused.',
    children: <Button variant="outline">V</Button>,
  },
} satisfies Meta<typeof PreferenceField>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const LongDescription: Story = {
  args: {
    description:
      'Works while Guildcore is focused, also while you type. Until you set a key, others in the call cannot hear you, even when you are not muted.',
  },
};
