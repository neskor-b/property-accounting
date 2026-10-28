import { type AnyRoute, createRoute } from '@tanstack/react-router';
import { DocumentTypeCardPage } from './pages/DocumentTypeCardPage';
import { DocumentTypeCreatePage } from './pages/DocumentTypeCreatePage';

// The feature has no navigation item: the create screen and the type card are reachable only from
// the «Типи документів» tab of the settings screen, which is already in the menu.
export function createDocumentTypeRoutes<TParent extends AnyRoute>(parentRoute: TParent) {
  const cardRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/document-types/$documentTypeId',
    staticData: { screenLabel: 'Тип документа', sectionKey: 'settings' },
    component: DocumentTypeCardPage,
  });

  const newTypeRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/document-types/new',
    staticData: { screenLabel: 'Новий тип документа', sectionKey: 'settings' },
    component: DocumentTypeCreatePage,
  });

  return [newTypeRoute, cardRoute] as const;
}
