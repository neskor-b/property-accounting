// Document types are configuration read by other features; this feature owns no screen, so its
// public API is the two hooks the documents feature actually calls. `DocumentTypesRendererError`
// stays internal: no consumer narrows on it, and every message it carries is already Ukrainian.
export { useDocumentTypeStatuses, useDocumentTypes } from './api/document-type-api';
