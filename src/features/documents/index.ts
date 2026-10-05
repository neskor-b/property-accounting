export { createDocumentRoutes, documentsNavigationItem } from './routes';
// The field that picks a basis document is exported for the same reason `ReferenceSelect` is
// (docs/rules/renderer.md §3a): the feature that owns documents owns the one field that chooses
// one, including its in-place creation, rather than leaving that to a consumer.
export { BasisDocumentSelect } from './ui/BasisDocumentSelect';
// The same creation modal the basis-document field opens; the inventory card's documents tab
// creates a document and attaches it (design §3.7), so one form, one duplicate warning.
export { DocumentCreateModal } from './ui/DocumentCreateModal';
// Generated files can link to any registered document. BasisDocumentSelect requires a type
// allowlist, so the generated-file picker reuses this feature-owned unrestricted source.
export { useDocumentOptionSource } from './api/document-api';
// Видалення операції змінює перелік пов'язаних операцій на картці документа.
// Ключами документів володіє ця фіча, тож інвалідатор експортує саме вона
// (docs/rules/renderer.md §3a) — перший міжфічевий викликач з'явився в пункті 7a.
export { invalidateDocument } from './api/document-api';
// The inventory list filters by one document: its field offers only documents linked to inventory,
// and its chip names the applied document with the same label the field shows.
export { useDocumentLabel } from './api/document-api';
export { formatDocumentLabel } from './lib/format-document-label';
