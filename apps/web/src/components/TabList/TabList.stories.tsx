import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { Icons } from '../Icons/Icons';
import { TabList, type TabListProps } from './TabList';

const meta = {
  title: 'Components/TabList',
  component: TabList,
  args: {
    label: 'Sections',
    idPrefix: 'story',
    activeId: 'profile',
    tabs: [
      { id: 'profile', label: 'Profile', icon: Icons.User },
      { id: 'security', label: 'Security', icon: Icons.Lock },
      { id: 'voice', label: 'Voice', icon: Icons.Microphone },
    ],
    onSelect: () => undefined,
  },
  render: (args) => <SelectableTabs {...args} />,
} satisfies Meta<typeof TabList>;

export default meta;

type Story = StoryObj<typeof meta>;

function SelectableTabs(props: TabListProps<string>): React.JSX.Element {
  const [activeId, setActiveId] = useState(props.activeId);
  return <TabList {...props} activeId={activeId} onSelect={setActiveId} />;
}

/** Focus a tab, then use the arrow keys, Home and End. */
export const Default: Story = {};

export const LastActive: Story = { args: { activeId: 'voice' } };
