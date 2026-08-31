import { type AnyRoute, createRoute } from '@tanstack/react-router';
import type { NavigationItem } from '../../renderer/lib/navigation-item';
import { settingsSearchParamsSchema } from './model/settings-tab';
import { SettingsPage } from './pages/SettingsPage';

export const settingsNavigationItem: NavigationItem = {
  key: 'settings',
  label: 'Налаштування обліку',
  path: '/settings',
};

export function createSettingsRoutes<TParent extends AnyRoute>(parentRoute: TParent) {
  const settingsRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/settings',
    validateSearch: settingsSearchParamsSchema,
    component: SettingsPage,
  });

  return [settingsRoute] as const;
}
