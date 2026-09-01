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
import { createOperationRoutes } from '../../features/operations';
import { createSettingsRoutes } from '../../features/settings';
import { ApplicationShell } from './ApplicationShell';
import { WelcomePage } from './WelcomePage';

const rootRoute = createRootRoute({ component: ApplicationShell });

const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: WelcomePage,
});

export function createAppRouter(history: RouterHistory = createHashHistory()) {
  const routeTree = rootRoute.addChildren([
    homeRoute,
    ...createInventoryRoutes(rootRoute),
    ...createOperationRoutes(rootRoute),
    ...createDocumentRoutes(rootRoute),
    ...createDocumentTypeRoutes(rootRoute),
    ...createSettingsRoutes(rootRoute),
  ]);
  return createRouter({ routeTree, history, defaultNotFoundComponent: WelcomePage });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
