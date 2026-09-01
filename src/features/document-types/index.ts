// Document types are configuration read by other features, plus the type's own card route.
// The public API is the two hooks the documents feature actually calls, and the route factory
// the app router mounts.
export { useDocumentTypeStatuses, useDocumentTypes } from './api/document-type-api';
export { createDocumentTypeRoutes } from './routes';
