import { type AnyRoute, createRoute } from '@tanstack/react-router';
import type { NavigationItem } from '../../renderer/lib/navigation-item';
import { operationSearchParamsSchema } from './model/operation-search-params';
import { operationCreateSearchParamsSchema } from './model/operation-create-search-params';
import { OperationCardPage } from './pages/OperationCardPage';
import { OperationCreatePage } from './pages/OperationCreatePage';
import { OperationEditPage } from './pages/OperationEditPage';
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

  const createOperationRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/operations/new',
    validateSearch: operationCreateSearchParamsSchema,
    staticData: { screenLabel: 'Створення' },
    component: OperationCreatePage,
  });

  const cardRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/operations/$operationId',
    staticData: { screenLabel: 'Картка' },
    component: OperationCardPage,
  });

  const editOperationRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/operations/$operationId/edit',
    staticData: { screenLabel: 'Редагування' },
    component: OperationEditPage,
  });

  return [journalRoute, createOperationRoute, cardRoute, editOperationRoute] as const;
}
