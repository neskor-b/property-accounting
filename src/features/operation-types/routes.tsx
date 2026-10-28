import { type AnyRoute, createRoute } from '@tanstack/react-router';
import { OperationTypeCardPage } from './pages/OperationTypeCardPage';

// The feature has no navigation item: the type card is reachable only from the «Типи операцій» tab
// of the settings screen, which is already in the menu.
export function createOperationTypeRoutes<TParent extends AnyRoute>(parentRoute: TParent) {
  const cardRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/operation-types/$operationTypeId',
    staticData: { screenLabel: 'Тип операції', sectionKey: 'settings' },
    component: OperationTypeCardPage,
  });

  return [cardRoute] as const;
}
