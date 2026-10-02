import { type AnyRoute, createRoute } from '@tanstack/react-router';
import { responsiblePersonSearchSchema } from './model/responsible-person-search';
import { ResponsiblePersonCreatePage } from './pages/ResponsiblePersonCreatePage';
import { ResponsiblePersonPage } from './pages/ResponsiblePersonPage';

// Навігаційного пункту фіча не має: картка особи досяжна лише з вкладки «Відповідальні особи»
// екрана налаштувань, який уже стоїть у меню. Статичний `/new` перемагає параметр `$personId`.
export function createResponsiblePeopleRoutes<TParent extends AnyRoute>(parentRoute: TParent) {
  const createPersonRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/settings/people/new',
    staticData: { screenLabel: 'Нова особа', sectionKey: 'settings' },
    component: ResponsiblePersonCreatePage,
  });
  const personRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/settings/people/$personId',
    validateSearch: responsiblePersonSearchSchema,
    staticData: { screenLabel: 'Відповідальна особа', sectionKey: 'settings' },
    component: ResponsiblePersonPage,
  });

  return [createPersonRoute, personRoute] as const;
}
