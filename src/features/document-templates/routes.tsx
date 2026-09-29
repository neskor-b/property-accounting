import { type AnyRoute, createRoute } from '@tanstack/react-router';
import { documentTemplatesSearchSchema } from './model/document-templates-search';
import { templateGenerateSearchSchema } from './model/template-generate-search';
import { DocumentTemplatesPage } from './pages/DocumentTemplatesPage';
import { TemplateGeneratePage } from './pages/TemplateGeneratePage';

export function createDocumentTemplateRoutes<TParent extends AnyRoute>(parentRoute: TParent) {
  const listRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/tools/document-templates',
    validateSearch: documentTemplatesSearchSchema,
    staticData: { sectionKey: 'tools', screenLabel: 'Документи з шаблонів' },
    component: DocumentTemplatesPage,
  });
  const generateRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/tools/document-templates/$templateId/generate',
    validateSearch: templateGenerateSearchSchema,
    staticData: { sectionKey: 'tools', screenLabel: 'Формування документа' },
    component: TemplateGeneratePage,
  });
  return [listRoute, generateRoute] as const;
}
