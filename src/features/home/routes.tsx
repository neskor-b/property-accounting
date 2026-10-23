import { homeSearchParamsSchema } from './model/home-search-params';
import { type AnyRoute, createRoute } from '@tanstack/react-router';
import type { NavigationItem } from '../../renderer/lib/navigation-item';
import { HomePage } from './pages/HomePage';

export const homeNavigationItem: NavigationItem = { key: 'home', label: 'Головна', path: '/' };

export function createHomeRoutes<TParent extends AnyRoute>(parentRoute: TParent) {
  return [
    createRoute({
      getParentRoute: () => parentRoute,
      path: '/',
      component: HomePage,
      validateSearch: homeSearchParamsSchema,
    }),
  ] as const;
}
