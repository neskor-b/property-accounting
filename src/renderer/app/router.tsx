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
import { createSettingsRoutes } from '../../features/settings';
import { createResponsiblePeopleRoutes } from '../../features/responsible-people';
import { createDataRoutes } from '../../features/data';
import { createToolsRoutes } from '../../features/tools';
import { createDocumentTemplateRoutes, DocumentGeneratedFilesSection } from '../../features/document-templates';
import { ApplicationShell } from './ApplicationShell';

const rootRoute = createRootRoute({ component: ApplicationShell });

export function createAppRouter(history: RouterHistory = createHashHistory()) {
  const routeTree = rootRoute.addChildren([
    ...createHomeRoutes(rootRoute),
    ...createInventoryRoutes(rootRoute),
    ...createOperationRoutes(rootRoute),
    ...createDocumentRoutes(rootRoute, DocumentGeneratedFilesSection),
    ...createDocumentTypeRoutes(rootRoute),
    ...createSettingsRoutes(rootRoute),
    ...createResponsiblePeopleRoutes(rootRoute),
    ...createDataRoutes(rootRoute),
    ...createToolsRoutes(rootRoute),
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

  // Дві мітки, які маршрут оголошує про себе для смуги вікна. Маршрут — декларація
  // (§3), тому знання «цей екран зветься "Картка" і належить розділу X» живе там,
  // де оголошено сам маршрут, а не в таблиці відповідностей у композиційному корені.
  interface StaticDataRouteOption {
    /** Мітка екрана у смузі вікна. Кореневий маршрут розділу її не має: його називає меню. */
    readonly screenLabel?: string;
    /** Розділ меню, якому належить маршрут, коли його шлях цього не каже. */
    readonly sectionKey?: NavigationSectionKey;
  }
}
