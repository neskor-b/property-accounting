import { type AnyRoute, createRoute } from '@tanstack/react-router';
import { ImportPage } from './pages/ImportPage';
import { ReconcilePage } from './pages/ReconcilePage';

export function createExcelImportRoutes<TParent extends AnyRoute>(parentRoute: TParent) {
  return [
    createRoute({
      getParentRoute: () => parentRoute,
      path: '/tools/excel-reconcile',
      staticData: { sectionKey: 'tools', screenLabel: 'Звірка з відомістю' },
      component: ReconcilePage,
    }),
    createRoute({
      getParentRoute: () => parentRoute,
      path: '/tools/excel-import',
      staticData: { sectionKey: 'tools', screenLabel: 'Імпорт з Excel' },
      component: ImportPage,
    }),
  ] as const;
}
