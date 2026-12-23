import type { Decorator } from '@storybook/react-vite';

/** Lays a tab out in stories as its panel does on the page. */
export const settingsTabDecorator: Decorator = (Story) => (
  <div
    style={{ display: 'flex', flexDirection: 'column', gap: 32, width: 640 }}
  >
    <Story />
  </div>
);
