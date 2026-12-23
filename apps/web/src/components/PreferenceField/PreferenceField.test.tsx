import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PreferenceField } from './PreferenceField';

describe('PreferenceField', () => {
  it('shows the label, the description and the control', () => {
    render(
      <PreferenceField label="Motion" description="Turns off animations.">
        <button type="button">Reduce</button>
      </PreferenceField>,
    );

    expect(screen.getByText('Motion')).toBeInTheDocument();
    expect(screen.getByText('Turns off animations.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reduce' })).toBeInTheDocument();
  });
});
