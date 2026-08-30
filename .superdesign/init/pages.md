# Page dependency trees

All pages render inside `ApplicationShell` and inherit `appTheme` through `App`.

## /inventory/$inventoryId

Entry: `src/features/inventory/pages/InventoryCardPage/InventoryCardPage.tsx`

- `src/features/inventory/api/inventory-api.ts`
- `src/renderer/lib/components/PageTitle/PageTitle.tsx`
  - `src/renderer/lib/components/BackButton/BackButton.tsx`
- `src/renderer/lib/components/LoadingState/LoadingState.tsx`
- `src/renderer/lib/components/AlertState/AlertState.tsx`
- `src/renderer/lib/components/EmptyState/EmptyState.tsx`
- `src/features/inventory/ui/InventorySummary/InventorySummary.tsx`
  - `src/features/inventory/lib/formatInventoryHryvnia.ts`
  - `src/renderer/lib/utils/format-quantity.ts`
- `src/features/inventory/ui/InventoryCardTabs/InventoryCardTabs.tsx`
  - `src/features/inventory/ui/InventoryCardTabs.module.css`
  - `src/features/inventory/ui/InventoryForm/InventoryForm.tsx`
    - `src/features/inventory/ui/InventoryDetailsFields/InventoryDetailsFields.tsx`
    - `src/features/inventory/ui/InventoryForm.module.css`
- `src/renderer/app/ApplicationShell/ApplicationShell.tsx`
  - `src/renderer/app/ApplicationShell.module.css`
- `src/renderer/app/theme.ts`
- `src/renderer/styles/app.css`

## /inventory

Entry: `src/features/inventory/pages/InventoryPage/InventoryPage.tsx`

- `src/features/inventory/model/useInventorySearch.ts`
- `src/features/inventory/ui/InventoryTable/InventoryTable.tsx`
- `src/features/inventory/ui/InventoryFilterDrawer/InventoryFilterDrawer.tsx`
- `src/features/inventory/ui/InventoryFilterChips/InventoryFilterChips.tsx`
- `src/renderer/lib/components/PageTitle/PageTitle.tsx`
- `src/renderer/app/ApplicationShell/ApplicationShell.tsx`

## /operations

Entry: `src/features/operations/pages/OperationsPage/OperationsPage.tsx`

- `src/features/operations/model/useOperationJournal.ts`
- `src/features/operations/ui/OperationTable/OperationTable.tsx`
- `src/features/operations/ui/OperationFilterDrawer/OperationFilterDrawer.tsx`
- `src/features/operations/ui/OperationFilterChips/OperationFilterChips.tsx`
- `src/renderer/lib/components/PageTitle/PageTitle.tsx`
- `src/renderer/app/ApplicationShell/ApplicationShell.tsx`

## /operations/$operationId

Entry: `src/features/operations/pages/OperationCardPage/OperationCardPage.tsx`

- `src/features/operations/api/operation-api.ts`
- `src/features/operations/ui/OperationLinesDetails/OperationLinesDetails.tsx`
- `src/features/operations/ui/DeletePostedOperationModal/DeletePostedOperationModal.tsx`
- `src/renderer/lib/components/PageTitle/PageTitle.tsx`
- `src/renderer/app/ApplicationShell/ApplicationShell.tsx`

## /documents

Entry: `src/features/documents/pages/DocumentsPage/DocumentsPage.tsx`

- `src/features/documents/model/useDocumentSearch.ts`
- `src/features/documents/ui/DocumentTable/DocumentTable.tsx`
- `src/features/documents/ui/DocumentFilterDrawer/DocumentFilterDrawer.tsx`
- `src/features/documents/ui/DocumentFilterChips/DocumentFilterChips.tsx`
- `src/renderer/lib/components/PageTitle/PageTitle.tsx`
- `src/renderer/app/ApplicationShell/ApplicationShell.tsx`

## /documents/$documentId

Entry: `src/features/documents/pages/DocumentCardPage/DocumentCardPage.tsx`

- `src/features/documents/api/document-api.ts`
- `src/features/documents/ui/DocumentSummary/DocumentSummary.tsx`
- `src/features/documents/ui/DocumentCardTabs/DocumentCardTabs.tsx`
  - `src/features/documents/ui/DocumentCardTabs/DocumentDetailsTab/DocumentDetailsTab.tsx`
  - `src/features/documents/ui/DocumentCardTabs/DocumentLinksTab/DocumentLinksTab.tsx`
  - `src/features/documents/ui/DocumentCardTabs/DocumentOperationsTab/DocumentOperationsTab.tsx`
- `src/renderer/lib/components/PageTitle/PageTitle.tsx`
- `src/renderer/app/ApplicationShell/ApplicationShell.tsx`
