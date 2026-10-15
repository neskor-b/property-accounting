import { type AnyRoute, createRoute } from '@tanstack/react-router';
import { LabelsPage } from './pages/LabelsPage';

export function createLabelsRoutes<TParent extends AnyRoute>(parentRoute: TParent) {
  return [
    createRoute({
      getParentRoute: () => parentRoute,
      path: '/tools/labels',
      staticData: { sectionKey: 'tools', screenLabel: 'Етикетки' },
      component: LabelsPage,
    }),
  ] as const;
}
