import {
  createHashHistory,
  createRootRoute,
  createRoute,
  createRouter,
  type RouterHistory,
} from '@tanstack/react-router';
import { createDocumentRoutes } from '../../features/documents';
import { createDocumentTypeRoutes } from '../../features/document-types';
import { createInventoryRoutes } from '../../features/inventory';
import { createHomeRoutes } from '../../features/home';
import { createOperationRoutes } from '../../features/operations';
import { createSettingsRoutes } from '../../features/settings';
import { ApplicationShell } from './ApplicationShell';

const rootRoute = createRootRoute({ component: ApplicationShell });

export function createAppRouter(history: RouterHistory = createHashHistory()) {
  const routeTree = rootRoute.addChildren([
    ...createHomeRoutes(rootRoute),
    ...createInventoryRoutes(rootRoute),
    ...createOperationRoutes(rootRoute),
    ...createDocumentRoutes(rootRoute),
    ...createDocumentTypeRoutes(rootRoute),
    ...createSettingsRoutes(rootRoute),
  ]);
  return createRouter({ routeTree, history, defaultNotFoundComponent: () => 'Сторінку не знайдено' });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
