// Document types are configuration read by other features, plus the type's own card route.
// The public API is the two hooks other features actually call (documents; the inventory list's
// document-type tabs), and the route factory the app router mounts.
export { useDocumentTypeStatuses, useDocumentTypes } from './api/document-type-api';
export { createDocumentTypeRoutes } from './routes';

// The settings tab that edits document types.
export { DocumentTypeSection } from './ui/DocumentTypeSection';

// The create button with its dialog, for the operation types' basis editor (§8.7).
export { DocumentTypeQuickCreate } from './ui/DocumentTypeQuickCreate';
