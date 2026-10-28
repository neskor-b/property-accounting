import {
  createHashHistory,
  createRootRoute,
  createRouter,
  type RouterHistory,
} from '@tanstack/react-router';
import { createDocumentRoutes } from '../../features/documents';
import { createDocumentTypeRoutes } from '../../features/document-types';
import type { NavigationSectionKey } from '../lib/navigation-item';
import { createInventoryRoutes } from '../../features/inventory';
import { createHomeRoutes } from '../../features/home';
import { createOperationRoutes } from '../../features/operations';
import { createOperationTypeRoutes } from '../../features/operation-types';
import { createSettingsRoutes } from '../../features/settings';
import { createResponsiblePeopleRoutes } from '../../features/responsible-people';
import { createDataRoutes } from '../../features/data';
import { createToolsRoutes } from '../../features/tools';
import { createDataQualityRoutes } from '../../features/data-quality';
import { createLabelsRoutes } from '../../features/labels';
import { createExcelImportRoutes } from '../../features/excel-import';
import { createHelpRoutes } from '../../features/help';
import {
  createDocumentTemplateRoutes,
  DocumentGeneratedFilesSection,
} from '../../features/document-templates';
import { ApplicationShell } from './ApplicationShell';

const rootRoute = createRootRoute({ component: ApplicationShell });

export function createAppRouter(history: RouterHistory = createHashHistory()) {
  const routeTree = rootRoute.addChildren([
    ...createHomeRoutes(rootRoute),
    ...createInventoryRoutes(rootRoute),
    ...createOperationRoutes(rootRoute),
    ...createDocumentRoutes(rootRoute, DocumentGeneratedFilesSection),
    ...createDocumentTypeRoutes(rootRoute),
    ...createOperationTypeRoutes(rootRoute),
    ...createSettingsRoutes(rootRoute),
    ...createResponsiblePeopleRoutes(rootRoute),
    ...createDataRoutes(rootRoute),
    ...createToolsRoutes(rootRoute),
    ...createDataQualityRoutes(rootRoute),
    ...createLabelsRoutes(rootRoute),
    ...createExcelImportRoutes(rootRoute),
    ...createHelpRoutes(rootRoute),
    ...createDocumentTemplateRoutes(rootRoute),
  ]);
  return createRouter({
    routeTree,
    history,
    defaultNotFoundComponent: () => 'Сторінку не знайдено',
  });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }

  // The two labels a route declares about itself for the window chrome, so no lookup table in the
  // shell maps paths to names.
  interface StaticDataRouteOption {
    /** Screen label in the window strip. A section root route has none: the menu names it. */
    readonly screenLabel?: string;
    /** Menu section the route belongs to, when its path does not say so. */
    readonly sectionKey?: NavigationSectionKey;
  }
}
