export { createDocumentRoutes, documentsNavigationItem } from './routes';
// The field that picks a basis document is exported for the same reason `ReferenceSelect` is
// (docs/rules/renderer.md §3a): the feature that owns documents owns the one field that chooses
// one, including its in-place creation, rather than leaving that to a consumer.
export { BasisDocumentSelect } from './ui/BasisDocumentSelect';
// Видалення операції змінює перелік пов'язаних операцій на картці документа.
// Ключами документів володіє ця фіча, тож інвалідатор експортує саме вона
// (docs/rules/renderer.md §3a) — перший міжфічевий викликач з'явився в пункті 7a.
export { invalidateDocument } from './api/document-api';
