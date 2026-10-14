import { type AnyRoute, createRoute } from '@tanstack/react-router';
import type { NavigationItem } from '../../renderer/lib/navigation-item';
import { helpSearchParamsSchema } from './model/help-search-params';
import { HelpPage } from './pages/HelpPage';

export const helpNavigationItem: NavigationItem = {
  key: 'help',
  label: 'Довідка',
  path: '/help',
};

export function createHelpRoutes<TParent extends AnyRoute>(parentRoute: TParent) {
  const helpRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/help',
    validateSearch: helpSearchParamsSchema,
    component: HelpPage,
  });
  return [helpRoute] as const;
}
