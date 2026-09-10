import { type AnyRoute, createRoute } from '@tanstack/react-router';
import type { NavigationItem } from '../../renderer/lib/navigation-item';
import { inventoryCardSearchParamsSchema } from './model/inventory-card-search-params';
import { inventorySearchParamsSchema } from './model/inventory-search-params';
import { InventoryCardPage } from './pages/InventoryCardPage';
import { InventoryCreatePage } from './pages/InventoryCreatePage';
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

  const createCardRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/inventory/new',
    staticData: { screenLabel: 'Створення' },
    component: InventoryCreatePage,
  });

  const cardRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/inventory/$inventoryId',
    validateSearch: inventoryCardSearchParamsSchema,
    staticData: { screenLabel: 'Картка' },
    component: InventoryCardPage,
  });

  return [listRoute, createCardRoute, cardRoute] as const;
}
