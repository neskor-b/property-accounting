// Document types are configuration read by other features, plus the type's own card route.
// The public API is the two hooks other features actually call (documents; the inventory list's
// document-type tabs), and the route factory the app router mounts.
export { useDocumentTypeStatuses, useDocumentTypes } from './api/document-type-api';
export { createDocumentTypeRoutes } from './routes';

// Панель вкладки екрана налаштувань: фіча, що володіє конфігурацією, володіє і єдиним екраном,
// який її редагує (docs/rules/renderer.md §3a, прецедент ReferenceSection).
export { DocumentTypeSection } from './ui/DocumentTypeSection';
