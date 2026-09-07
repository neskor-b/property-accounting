import { type AnyRoute, createRoute } from '@tanstack/react-router';
import type { NavigationItem } from '../../renderer/lib/navigation-item';
import { DataPage } from './pages/DataPage';

export const dataNavigationItem: NavigationItem = {
  key: 'data',
  label: 'Дані й резервні копії',
  path: '/data',
};

export function createDataRoutes<TParent extends AnyRoute>(parentRoute: TParent) {
  const dataRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/data',
    component: DataPage,
  });

  return [dataRoute] as const;
}
