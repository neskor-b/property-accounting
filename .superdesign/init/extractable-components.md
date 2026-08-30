# Extractable components

## ApplicationShell

- Source: `src/renderer/app/ApplicationShell/ApplicationShell.tsx`
- Category: layout
- Description: persistent dark sidebar with brand label, six navigation items and a padded workspace.
- Extractable props: `activeItem` (string, default `inventory`), `collapsed` (boolean, default `false`).
- Hardcoded: icons, Ukrainian navigation labels, sidebar colors, width and workspace padding.

## PageTitle

- Source: `src/renderer/lib/components/PageTitle/PageTitle.tsx`
- Category: basic
- Description: level-3 page title with optional icon-only back action.
- Extractable props: `title` (string), `showBack` (boolean).
- Hardcoded: typography level, spacing and back icon.

## InventorySummary

- Source: `src/features/inventory/ui/InventorySummary/InventorySummary.tsx`
- Category: basic
- Description: compact summary card with three quantitative statistics and four metadata fields.
- Extractable props: none for shared layout; draft content should be hardcoded realistic example data.
- Hardcoded: labels, grid, formatting and card styling.
