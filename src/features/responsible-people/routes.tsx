import { type AnyRoute, createRoute } from '@tanstack/react-router';
import { responsiblePersonSearchSchema } from './model/responsible-person-search';
import { locationSearchSchema } from './model/location-search';
import { LocationPage } from './pages/LocationPage';
import { ResponsiblePersonCreatePage } from './pages/ResponsiblePersonCreatePage';
import { ResponsiblePersonPage } from './pages/ResponsiblePersonPage';

// Навігаційного пункту фіча не має: картка особи досяжна лише з вкладки «Відповідальні особи»,
// картка місця — з вкладки «Місця зберігання» екрана налаштувань, який уже стоїть у меню. Статичний `/new` перемагає параметр `$personId`.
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

  const locationRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/settings/locations/$locationId',
    validateSearch: locationSearchSchema,
    staticData: { screenLabel: 'Місце зберігання', sectionKey: 'settings' },
    component: LocationPage,
  });

  return [createPersonRoute, personRoute, locationRoute] as const;
}
