import {
  type AnyRoute,
  createRoute,
  useNavigate,
  useParams,
  useSearch,
} from '@tanstack/react-router';
import type { NavigationItem } from '../../renderer/lib/navigation-item';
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
    component: InventoryListRoute,
  });

  function InventoryListRoute() {
    // `listRoute.useSearch()` cannot narrow its search here: TParent is generic, so the
    // route's id is not a literal type until it is registered in the composition root's
    // router tree. The standalone hook keyed by the route's literal path resolves correctly.
    const navigate = useNavigate({ from: '/inventory' });
    const params = useSearch({ from: '/inventory' });
    return (
      <InventoryPage
        params={params}
        setParams={(next) =>
          navigate({ to: '/inventory', search: (current) => ({ ...current, ...next }) })
        }
      />
    );
  }

  const cardRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/inventory/$inventoryId',
    component: InventoryCardRoute,
  });

  function InventoryCardRoute() {
    // `cardRoute.useParams()` cannot narrow its params here: TParent is generic, so the
    // route's id is not a literal type until it is registered in the composition root's
    // router tree. The standalone hook keyed by the route's literal path resolves correctly.
    const { inventoryId } = useParams({ from: '/inventory/$inventoryId' });
    return <InventoryCardPage inventoryId={inventoryId} />;
  }

  return [listRoute, cardRoute] as const;
}
