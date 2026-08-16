import { type AnyRoute, createRoute, useParams } from '@tanstack/react-router';
import { InventoryCardPage } from './ui/InventoryCardPage';
import { InventoryPage } from './ui/InventoryPage';

export function createInventoryRoutes<TParent extends AnyRoute>(parentRoute: TParent) {
  const listRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/inventory',
    component: InventoryPage,
  });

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
