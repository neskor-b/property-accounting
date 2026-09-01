import { type AnyRoute, createRoute } from '@tanstack/react-router';
import { DocumentTypeCardPage } from './pages/DocumentTypeCardPage';

// Навігаційного пункту фіча не має: картка типу досяжна лише з вкладки «Типи документів»
// екрана налаштувань, який уже стоїть у меню.
export function createDocumentTypeRoutes<TParent extends AnyRoute>(parentRoute: TParent) {
  const cardRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/document-types/$documentTypeId',
    component: DocumentTypeCardPage,
  });

  return [cardRoute] as const;
}
