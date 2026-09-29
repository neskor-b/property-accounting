import { type AnyRoute, createRoute } from '@tanstack/react-router';
import type { ComponentType } from 'react';
import type { NavigationItem } from '../../renderer/lib/navigation-item';
import { documentCardSearchParamsSchema } from './model/document-card-search-params';
import { documentSearchParamsSchema } from './model/document-search-params';
import { DocumentCardPage } from './pages/DocumentCardPage';
import { DocumentCreatePage } from './pages/DocumentCreatePage';
import { DocumentsPage } from './pages/DocumentsPage';

export const documentsNavigationItem: NavigationItem = {
  key: 'documents',
  label: 'Документи',
  path: '/documents',
};

export function createDocumentRoutes<TParent extends AnyRoute>(
  parentRoute: TParent,
  GeneratedFilesSection: ComponentType<{ readonly documentId: string }>,
) {
  const listRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/documents',
    validateSearch: documentSearchParamsSchema,
    component: DocumentsPage,
  });

  const createDocumentRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/documents/new',
    staticData: { screenLabel: 'Створення' },
    component: DocumentCreatePage,
  });

  const cardRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/documents/$documentId',
    validateSearch: documentCardSearchParamsSchema,
    staticData: { screenLabel: 'Картка' },
    beforeLoad: () => ({ GeneratedFilesSection }),
    component: DocumentCardPage,
  });

  return [listRoute, createDocumentRoute, cardRoute] as const;
}
