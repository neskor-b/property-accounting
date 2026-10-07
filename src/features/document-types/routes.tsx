import { type AnyRoute, createRoute } from '@tanstack/react-router';
import { DocumentTypeCardPage } from './pages/DocumentTypeCardPage';

// The feature has no navigation item: the type card is reachable only from the «Типи документів» tab
// of the settings screen, which is already in the menu.
export function createDocumentTypeRoutes<TParent extends AnyRoute>(parentRoute: TParent) {
  const cardRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/document-types/$documentTypeId',
    staticData: { screenLabel: 'Тип документа', sectionKey: 'settings' },
    component: DocumentTypeCardPage,
  });

  return [cardRoute] as const;
}
