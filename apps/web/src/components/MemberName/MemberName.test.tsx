import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MemberName } from './MemberName';

describe('MemberName', () => {
  it.each([
    ['administrator', 'Rowan Ash, Administrator'],
    ['moderator', 'Rowan Ash, Moderator'],
  ] as const)('labels the %s tier for screen readers', (tier, text) => {
    const { container } = render(
      <MemberName tier={tier}>Rowan Ash</MemberName>,
    );

    const name = container.firstElementChild;
    expect(name).toHaveAttribute('data-tier', tier);
    expect(name).toHaveTextContent(text);
  });

  it('adds no label for a common member', () => {
    const { container } = render(
      <MemberName tier="member">Rowan Ash</MemberName>,
    );

    const name = container.firstElementChild;
    expect(name).toHaveAttribute('data-tier', 'member');
    expect(name?.textContent).toBe('Rowan Ash');
  });

  it('keeps a plain name without a tier', () => {
    const { container } = render(<MemberName>Rowan Ash</MemberName>);

    expect(container.firstElementChild).not.toHaveAttribute('data-tier');
    expect(screen.getByText('Rowan Ash')).toBeInTheDocument();
  });
});
