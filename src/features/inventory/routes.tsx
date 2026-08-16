import { type AnyRoute, createRoute } from '@tanstack/react-router';
import type { NavigationItem } from '../../renderer/lib/navigation-item';
import { inventoryCardSearchParamsSchema } from './model/inventory-card-search-params';
import { inventorySearchParamsSchema } from './model/inventory-search-params';
import { InventoryCardPage } from './pages/InventoryCardPage';
import { InventoryPage } from './pages/InventoryPage';

export const inventoryNavigationItem: NavigationItem = {
  key: 'inventory',
  label: 'Майно',
  path: '/inventory',
};

export function createInventoryRoutes<TParent extends AnyRoute>(parentRoute: TParent) {
  const listRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/inventory',
    validateSearch: inventorySearchParamsSchema,
    component: InventoryPage,
  });

  const cardRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/inventory/$inventoryId',
    validateSearch: inventoryCardSearchParamsSchema,
    component: InventoryCardPage,
  });

  return [listRoute, cardRoute] as const;
}
