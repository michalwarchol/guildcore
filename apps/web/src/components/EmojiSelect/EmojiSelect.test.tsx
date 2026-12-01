import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { EmojiSelect } from './EmojiSelect';

function Harness(): React.JSX.Element {
  const [value, setValue] = useState('');
  return (
    <EmojiSelect id="emoji" label="Emoji" value={value} onChange={setValue} />
  );
}

describe('EmojiSelect', () => {
  it('chooses an emoji from the grid', () => {
    render(<Harness />);

    fireEvent.click(screen.getByRole('button', { name: 'Emoji' }));
    fireEvent.click(screen.getByRole('option', { name: '🎧' }));

    expect(
      screen.getByRole('button', { name: 'Emoji: 🎧' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('moves across the grid and chooses with enter', () => {
    render(<Harness />);

    fireEvent.click(screen.getByRole('button', { name: 'Emoji' }));
    const list = screen.getByRole('listbox');
    fireEvent.keyDown(list, { key: 'ArrowRight' });
    fireEvent.keyDown(list, { key: 'Enter' });

    expect(
      screen.getByRole('button', { name: 'Emoji: 🎮' }),
    ).toBeInTheDocument();
  });
});
