import { documentsNavigationItem } from '../../features/documents';
import { inventoryNavigationItem } from '../../features/inventory';
import { homeNavigationItem } from '../../features/home';
import { operationsNavigationItem } from '../../features/operations';
import { settingsNavigationItem } from '../../features/settings';
import { dataNavigationItem } from '../../features/data';
import { toolsNavigationItem } from '../../features/tools';
import { helpNavigationItem } from '../../features/help';
import type { NavigationItem, NavigationSectionKey } from '../lib/navigation-item';

// Published by features (`inventoryNavigationItem`, `documentsNavigationItem`) plus the sections
// the shell owns until a feature exists for them. `path: null` keeps a section visible but
// inert — see NavigationItem.
export const primaryNavigationItems: readonly NavigationItem[] = [
  homeNavigationItem,
  inventoryNavigationItem,
  operationsNavigationItem,
  documentsNavigationItem,
  toolsNavigationItem,
];

export const utilityNavigationItems: readonly NavigationItem[] = [
  settingsNavigationItem,
  dataNavigationItem,
  helpNavigationItem,
];

export const navigationItems: readonly NavigationItem[] = [
  ...primaryNavigationItems,
  ...utilityNavigationItems,
];

export function selectedNavigationKey(
  pathname: string,
  declaredSectionKey?: NavigationSectionKey,
): NavigationSectionKey {
  if (declaredSectionKey !== undefined) {
    return declaredSectionKey;
  }

  const matches = navigationItems.filter(
    (item) =>
      item.path !== null &&
      item.path !== '/' &&
      (pathname === item.path || pathname.startsWith(`${item.path}/`)),
  );
  return matches.at(0)?.key ?? 'home';
}
