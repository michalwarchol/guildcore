import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MemberGroup } from './MemberGroup';

function renderGroup(defaultExpanded?: boolean) {
  return render(
    <MemberGroup title="Online" count={2} defaultExpanded={defaultExpanded}>
      <li>Ada</li>
      <li>Bea</li>
    </MemberGroup>,
  );
}

describe('MemberGroup', () => {
  it('starts expanded and shows the title with the count', () => {
    renderGroup();

    const toggle = screen.getByRole('button', { name: 'Online — 2' });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Ada')).toBeVisible();
  });

  it('collapses and expands its list', () => {
    renderGroup();
    const toggle = screen.getByRole('button', { name: 'Online — 2' });

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('listitem')).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('can start collapsed', () => {
    renderGroup(false);

    expect(screen.getByRole('button', { name: 'Online — 2' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });

  it('points the toggle at the list it controls', () => {
    renderGroup();

    const toggle = screen.getByRole('button', { name: 'Online — 2' });
    expect(screen.getByRole('list')).toHaveAttribute(
      'id',
      toggle.getAttribute('aria-controls'),
    );
  });
});
