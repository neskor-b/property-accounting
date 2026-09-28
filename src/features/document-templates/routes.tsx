import { type AnyRoute, createRoute } from '@tanstack/react-router';
import { documentTemplatesSearchSchema } from './model/document-templates-search';
import { DocumentTemplatesPage } from './pages/DocumentTemplatesPage';
import { TemplateMarkingPage } from './pages/TemplateMarkingPage';
import { TemplateGeneratePage } from './pages/TemplateGeneratePage';

export function createDocumentTemplateRoutes<TParent extends AnyRoute>(parentRoute: TParent) {
  const listRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/tools/document-templates',
    validateSearch: documentTemplatesSearchSchema,
    staticData: { sectionKey: 'tools', screenLabel: 'Документи з шаблонів' },
    component: DocumentTemplatesPage,
  });
  const markingRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/tools/document-templates/$templateId',
    staticData: { sectionKey: 'tools', screenLabel: 'Розмітка шаблону' },
    component: TemplateMarkingPage,
  });
  const generateRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/tools/document-templates/$templateId/generate',
    staticData: { sectionKey: 'tools', screenLabel: 'Формування документа' },
    component: TemplateGeneratePage,
  });
  return [listRoute, markingRoute, generateRoute] as const;
}
