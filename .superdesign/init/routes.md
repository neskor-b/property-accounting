# Routes

Router: TanStack Router with hash history. All routes use `ApplicationShell`.

| URL                             | Component                                                                   |
| ------------------------------- | --------------------------------------------------------------------------- |
| `/`                             | `src/renderer/app/WelcomePage/WelcomePage.tsx`                              |
| `/inventory`                    | `src/features/inventory/pages/InventoryPage/InventoryPage.tsx`              |
| `/inventory/new`                | `src/features/inventory/pages/InventoryCreatePage/InventoryCreatePage.tsx`  |
| `/inventory/$inventoryId`       | `src/features/inventory/pages/InventoryCardPage/InventoryCardPage.tsx`      |
| `/operations`                   | `src/features/operations/pages/OperationsPage/OperationsPage.tsx`           |
| `/operations/new`               | `src/features/operations/pages/OperationCreatePage/OperationCreatePage.tsx` |
| `/operations/$operationId`      | `src/features/operations/pages/OperationCardPage/OperationCardPage.tsx`     |
| `/operations/$operationId/edit` | `src/features/operations/pages/OperationEditPage/OperationEditPage.tsx`     |
| `/documents`                    | `src/features/documents/pages/DocumentsPage/DocumentsPage.tsx`              |
| `/documents/new`                | `src/features/documents/pages/DocumentCreatePage/DocumentCreatePage.tsx`    |
| `/documents/$documentId`        | `src/features/documents/pages/DocumentCardPage/DocumentCardPage.tsx`        |

## Root router config

```tsx
import {
  createHashHistory,
  createRootRoute,
  createRoute,
  createRouter,
  type RouterHistory,
} from '@tanstack/react-router';
import { createDocumentRoutes } from '../../features/documents';
import { createInventoryRoutes } from '../../features/inventory';
import { createOperationRoutes } from '../../features/operations';
import { ApplicationShell } from './ApplicationShell';
import { WelcomePage } from './WelcomePage';
const rootRoute = createRootRoute({ component: ApplicationShell });
const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: WelcomePage,
});
export function createAppRouter(history: RouterHistory = createHashHistory()) {
  const routeTree = rootRoute.addChildren([
    homeRoute,
    ...createInventoryRoutes(rootRoute),
    ...createOperationRoutes(rootRoute),
    ...createDocumentRoutes(rootRoute),
  ]);
  return createRouter({ routeTree, history, defaultNotFoundComponent: WelcomePage });
}
```
