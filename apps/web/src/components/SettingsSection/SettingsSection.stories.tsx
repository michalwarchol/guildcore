import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from '../Button/Button';
import { SettingsSection } from './SettingsSection';

const meta = {
  title: 'Components/SettingsSection',
  component: SettingsSection,
  args: { title: 'Active sessions', children: 'Section content' },
} satisfies Meta<typeof SettingsSection>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const WithAction: Story = {
  args: { action: <Button variant="outline">Sign out all</Button> },
};

export const Danger: Story = {
  args: { title: 'Delete account', danger: true },
};
