// Reference catalogs (locations, responsible persons, statuses, accounting books, document
// registers) are configuration read by other features; this feature owns no screen yet (item 9
// of the roadmap adds one), so its public API is a read hook and a create mutation — the latter
// lets forms create entries without leaving (§8.7). `ReferencesRendererError` stays internal:
// no consumer narrows on it, and every message it carries is already Ukrainian.
export { useCreateReference, useReferenceOptions } from './api/reference-api';
export { ReferenceSelect } from './ui/ReferenceSelect';
