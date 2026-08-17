import { type AnyRoute, createRoute } from '@tanstack/react-router';
import type { NavigationItem } from '../../renderer/lib/navigation-item';
import { documentSearchParamsSchema } from './model/document-search-params';
import { DocumentsPage } from './pages/DocumentsPage';

export const documentsNavigationItem: NavigationItem = {
  key: 'documents',
  label: 'Документи',
  path: '/documents',
};

export function createDocumentRoutes<TParent extends AnyRoute>(parentRoute: TParent) {
  const listRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/documents',
    validateSearch: documentSearchParamsSchema,
    component: DocumentsPage,
  });

  return [listRoute] as const;
}
