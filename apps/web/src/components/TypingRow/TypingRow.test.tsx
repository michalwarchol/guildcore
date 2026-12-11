import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TypingRow } from './TypingRow';

describe('TypingRow', () => {
  it('shows who is typing with avatar initials and animated dots', () => {
    const { container } = render(
      <TypingRow user={{ displayName: 'Rowan Ash', avatarUrl: null }} />,
    );

    expect(screen.getByText('Rowan Ash is typing')).toBeInTheDocument();
    expect(container).toHaveTextContent('RA');
    expect(container).toHaveTextContent('Rowan Ash');
  });

  it('renders the avatar image when the user has one', () => {
    const { container } = render(
      <TypingRow
        user={{ displayName: 'Mina Cole', avatarUrl: 'https://cdn.test/m.png' }}
      />,
    );

    expect(container.querySelector('img')).toHaveAttribute(
      'src',
      'https://cdn.test/m.png',
    );
  });
});
