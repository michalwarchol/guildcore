import { useRef, type KeyboardEvent } from 'react';
import { Icon } from '../Icons/Icon';
import type { Icons } from '../Icons/Icons';
import styles from './TabList.module.scss';
import {
  tabElementId,
  tabIndexAfterKey,
  tabPanelElementId,
} from './TabList.utils';

export type TabItem<T extends string> = {
  id: T;
  label: string;
  icon: Icons;
};

export type TabListProps<T extends string> = {
  label: string;
  tabs: ReadonlyArray<TabItem<T>>;
  activeId: T;
  /** Ties tabs to their panels, see `tabElementId` and `tabPanelElementId`. */
  idPrefix: string;
  onSelect: (id: T) => void;
};

/** A column of tabs. Only the active one is in the tab order; arrows move. */
export function TabList<T extends string>({
  label,
  tabs,
  activeId,
  idPrefix,
  onSelect,
}: TabListProps<T>): React.JSX.Element {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  function onKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ): void {
    // Alt+Left, for one, goes back in the browser.
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
      return;
    }
    const nextIndex = tabIndexAfterKey(event.key, index, tabs.length);
    const next = nextIndex === null ? undefined : tabs[nextIndex];
    if (nextIndex === null || !next) {
      return;
    }
    event.preventDefault();
    tabRefs.current[nextIndex]?.focus();
    onSelect(next.id);
  }

  return (
    <div
      className={styles.list}
      role="tablist"
      aria-label={label}
      aria-orientation="vertical"
    >
      {tabs.map((tab, index) => {
        const active = tab.id === activeId;
        return (
          <button
            key={tab.id}
            ref={(node) => {
              tabRefs.current[index] = node;
            }}
            id={tabElementId(idPrefix, tab.id)}
            type="button"
            role="tab"
            className={styles.tab}
            aria-selected={active}
            aria-controls={tabPanelElementId(idPrefix, tab.id)}
            tabIndex={active ? 0 : -1}
            onClick={() => onSelect(tab.id)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            <Icon name={tab.icon} />
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
