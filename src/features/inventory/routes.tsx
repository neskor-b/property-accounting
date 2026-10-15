import { type AnyRoute, createRoute } from '@tanstack/react-router';
import type { NavigationItem } from '../../renderer/lib/navigation-item';
import { inventoryAsOfSearchParamsSchema } from './model/inventory-as-of-search-params';
import { inventoryTurnoverSearchParamsSchema } from './model/inventory-turnover-search-params';
import { inventoryCardSearchParamsSchema } from './model/inventory-card-search-params';
import { inventorySearchParamsSchema } from './model/inventory-search-params';
import { InventoryAsOfPage } from './pages/InventoryAsOfPage';
import { InventoryTurnoverPage } from './pages/InventoryTurnoverPage';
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

  const asOfRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/tools/inventory-as-of',
    validateSearch: inventoryAsOfSearchParamsSchema,
    staticData: { sectionKey: 'tools', screenLabel: 'Залишки на дату' },
    component: InventoryAsOfPage,
  });

  const turnoverRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/tools/turnover',
    validateSearch: inventoryTurnoverSearchParamsSchema,
    staticData: { sectionKey: 'tools', screenLabel: 'Оборотна відомість' },
    component: InventoryTurnoverPage,
  });

  return [listRoute, createCardRoute, cardRoute, asOfRoute, turnoverRoute] as const;
}
