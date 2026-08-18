// Reference catalogs (locations, responsible persons, statuses, accounting books, document
// registers) are configuration read by other features; this feature owns no screen yet (item 9
// of the roadmap adds one), so its public API is the one hook other features actually call.
// `ReferencesRendererError` stays internal: no consumer narrows on it, and every message it
// carries is already Ukrainian.
export { useReferenceOptions } from './api/reference-api';
