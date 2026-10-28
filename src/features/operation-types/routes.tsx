import { type AnyRoute, createRoute } from '@tanstack/react-router';
import { OperationTypeCardPage } from './pages/OperationTypeCardPage';
import { OperationTypeCreatePage } from './pages/OperationTypeCreatePage';

// The feature has no navigation item: the create screen and the type card are reachable only from
// the «Типи операцій» tab of the settings screen, which is already in the menu.
export function createOperationTypeRoutes<TParent extends AnyRoute>(parentRoute: TParent) {
  const cardRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/operation-types/$operationTypeId',
    staticData: { screenLabel: 'Тип операції', sectionKey: 'settings' },
    component: OperationTypeCardPage,
  });

  const newTypeRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/operation-types/new',
    staticData: { screenLabel: 'Новий тип операції', sectionKey: 'settings' },
    component: OperationTypeCreatePage,
  });

  return [newTypeRoute, cardRoute] as const;
}
