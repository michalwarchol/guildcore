import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SettingsSection } from './SettingsSection';

describe('SettingsSection', () => {
  it('is a region named by its heading', () => {
    render(<SettingsSection title="Password">Content</SettingsSection>);

    const region = screen.getByRole('region', { name: 'Password' });
    expect(
      within(region).getByRole('heading', { level: 2, name: 'Password' }),
    ).toBeInTheDocument();
    expect(region).toHaveTextContent('Content');
  });

  it('shows an action', () => {
    render(
      <SettingsSection
        title="Sessions"
        action={<button type="button">Sign out all</button>}
        danger
      >
        Content
      </SettingsSection>,
    );

    expect(
      screen.getByRole('button', { name: 'Sign out all' }),
    ).toBeInTheDocument();
  });
});
