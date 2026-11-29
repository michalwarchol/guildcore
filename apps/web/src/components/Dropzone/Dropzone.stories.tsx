import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { Dropzone } from './Dropzone';

const preview =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';

const meta = {
  title: 'Components/Dropzone',
  component: Dropzone,
  args: {
    id: 'guild-icon',
    label: 'Guild icon',
    accept: 'image/jpeg,image/png,image/webp,image/gif',
    onFile: fn(),
    hint: 'JPEG, PNG, WebP, or GIF up to 2 MB.',
  },
} satisfies Meta<typeof Dropzone>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Empty: Story = {};

export const WithImage: Story = {
  args: {
    fileName: 'icon.png',
    previewUrl: preview,
    onClear: fn(),
  },
};
