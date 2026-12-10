import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { FileCard } from './FileCard';

const PREVIEW =
  'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"%3E%3Crect width="40" height="40" fill="%235865f2"/%3E%3Ccircle cx="14" cy="14" r="5" fill="%23fff"/%3E%3C/svg%3E';

const meta = {
  title: 'Components/FileCard',
  component: FileCard,
  args: {
    name: 'raid-plan.pdf',
    size: 482_133,
    contentType: 'application/pdf',
  },
  decorators: [
    (Story) => (
      <div style={{ width: 360 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof FileCard>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Attachment: Story = {
  args: { onRemove: fn() },
};

export const ImageWithPreview: Story = {
  args: {
    name: 'boss-fight.png',
    size: 2_310_400,
    contentType: 'image/png',
    previewUrl: PREVIEW,
    onRemove: fn(),
  },
};

export const LongName: Story = {
  args: {
    name: 'season-4-final-standings-with-all-tiebreakers-and-notes.xlsx',
    size: 91_200,
    contentType:
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    onRemove: fn(),
  },
};

export const DownloadLink: Story = {
  args: { href: '#raid-plan' },
};

export const Disabled: Story = {
  args: { onRemove: fn(), disabled: true },
};
