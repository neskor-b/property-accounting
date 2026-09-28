import { type AnyRoute, createRoute } from '@tanstack/react-router';
import type { NavigationItem } from '../../renderer/lib/navigation-item';
import { ToolsPage } from './pages/ToolsPage';

export const toolsNavigationItem: NavigationItem = {
  key: 'tools',
  label: 'Інструменти',
  path: '/tools',
};

export function createToolsRoutes<TParent extends AnyRoute>(parentRoute: TParent) {
  const toolsRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/tools',
    staticData: { sectionKey: 'tools' },
    component: ToolsPage,
  });
  return [toolsRoute] as const;
}
