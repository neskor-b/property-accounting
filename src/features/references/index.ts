// Reference catalogs (locations, responsible persons, statuses, accounting books, document
// registers) are configuration read by other features; this feature owns no screen yet (item 9
// of the roadmap adds one). The public API is a read hook other features' `ui`/`pages` genuinely
// consume, and the `ReferenceSelect` field itself, which lets a form create a catalog entry
// without leaving it (§8.7). `useCreateReference` stays internal: only `ReferenceSelect` calls it,
// via a same-feature import. `ReferencesRendererError` stays internal too: no consumer narrows on
// it, and every message it carries is already Ukrainian.
export { useReferenceOptions } from './api/reference-api';
export { ReferenceSelect } from './ui/ReferenceSelect';
