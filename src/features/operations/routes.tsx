import { type AnyRoute, createRoute } from '@tanstack/react-router';
import type { NavigationItem } from '../../renderer/lib/navigation-item';
import { operationSearchParamsSchema } from './model/operation-search-params';
import { OperationCardPage } from './pages/OperationCardPage';
import { OperationsPage } from './pages/OperationsPage';

export const operationsNavigationItem: NavigationItem = {
  key: 'operations',
  label: 'Операції',
  path: '/operations',
};

export function createOperationRoutes<TParent extends AnyRoute>(parentRoute: TParent) {
  const journalRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/operations',
    validateSearch: operationSearchParamsSchema,
    component: OperationsPage,
  });

  const cardRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/operations/$operationId',
    component: OperationCardPage,
  });

  return [journalRoute, cardRoute] as const;
}
