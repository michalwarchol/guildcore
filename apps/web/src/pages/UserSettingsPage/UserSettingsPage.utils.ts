import type { UseQueryResult } from '@tanstack/react-query';
import { Icons } from '../../components/Icons/Icons';
import type { TabItem } from '../../components/TabList/TabList';
import type { Loadable } from './UserSettingsPage.types';

export const settingsTabParam = 'tab';

export const settingsTabs = [
  { id: 'profile', label: 'Profile', icon: Icons.User },
  { id: 'security', label: 'Security', icon: Icons.Lock },
  { id: 'account', label: 'Account', icon: Icons.Settings },
  { id: 'voice', label: 'Voice', icon: Icons.Microphone },
  { id: 'appearance', label: 'Appearance', icon: Icons.Palette },
] as const satisfies ReadonlyArray<TabItem<string>>;

export type SettingsTabId = (typeof settingsTabs)[number]['id'];

export function readTab(value: string | null): SettingsTabId {
  return settingsTabs.find((tab) => tab.id === value)?.id ?? 'profile';
}

export function toLoadable<T>(query: UseQueryResult<T>): Loadable<T> {
  return {
    data: query.data,
    loading: query.isPending,
    failed: query.isError,
  };
}
