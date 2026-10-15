import { type AnyRoute, createRoute } from '@tanstack/react-router';
import { DataQualityPage } from './pages/DataQualityPage';

export function createDataQualityRoutes<TParent extends AnyRoute>(parentRoute: TParent) {
  return [
    createRoute({
      getParentRoute: () => parentRoute,
      path: '/tools/data-quality',
      staticData: { sectionKey: 'tools', screenLabel: 'Перевірка даних' },
      component: DataQualityPage,
    }),
  ] as const;
}
