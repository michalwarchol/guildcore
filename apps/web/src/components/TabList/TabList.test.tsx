import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Icons } from '../Icons/Icons';
import { TabList } from './TabList';

const tabs = [
  { id: 'one', label: 'One', icon: Icons.User },
  { id: 'two', label: 'Two', icon: Icons.Lock },
  { id: 'three', label: 'Three', icon: Icons.Settings },
] as const;

type TabId = (typeof tabs)[number]['id'];

function renderTabs(onSelect = vi.fn()) {
  function Example(): React.JSX.Element {
    const [activeId, setActiveId] = useState<TabId>('one');
    return (
      <TabList
        label="Sections"
        tabs={tabs}
        activeId={activeId}
        idPrefix="test"
        onSelect={(id) => {
          onSelect(id);
          setActiveId(id);
        }}
      />
    );
  }
  render(<Example />);
  return onSelect;
}

function tab(name: string): HTMLElement {
  return screen.getByRole('tab', { name });
}

describe('TabList', () => {
  it('marks the active tab and keeps only it in the tab order', () => {
    renderTabs();

    expect(screen.getByRole('tablist', { name: 'Sections' })).toBeVisible();
    expect(tab('One')).toHaveAttribute('aria-selected', 'true');
    expect(tab('One')).toHaveAttribute('tabindex', '0');
    expect(tab('One')).toHaveAttribute('aria-controls', 'test-panel-one');
    expect(tab('Two')).toHaveAttribute('aria-selected', 'false');
    expect(tab('Two')).toHaveAttribute('tabindex', '-1');
  });

  it('selects a tab on click', () => {
    const onSelect = renderTabs();

    fireEvent.click(tab('Two'));

    expect(onSelect).toHaveBeenCalledWith('two');
    expect(tab('Two')).toHaveAttribute('aria-selected', 'true');
  });

  it('moves focus and selection with the keyboard', () => {
    renderTabs();
    tab('One').focus();

    fireEvent.keyDown(tab('One'), { key: 'ArrowDown' });
    expect(tab('Two')).toHaveFocus();
    expect(tab('Two')).toHaveAttribute('aria-selected', 'true');

    fireEvent.keyDown(tab('Two'), { key: 'End' });
    expect(tab('Three')).toHaveFocus();

    fireEvent.keyDown(tab('Three'), { key: 'ArrowDown' });
    expect(tab('One')).toHaveFocus();
  });

  it('leaves browser shortcuts and other keys alone', () => {
    const onSelect = renderTabs();

    fireEvent.keyDown(tab('One'), { key: 'ArrowLeft', altKey: true });
    fireEvent.keyDown(tab('One'), { key: 'a' });

    expect(onSelect).not.toHaveBeenCalled();
  });
});
