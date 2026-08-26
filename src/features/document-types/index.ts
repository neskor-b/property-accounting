// Document types are configuration read by other features; this feature owns no screen, so its
// public API is the two hooks the documents feature actually calls.
export { useDocumentTypeStatuses, useDocumentTypes } from './api/document-type-api';
