export { createDocumentRoutes, documentsNavigationItem } from './routes';
// The field that picks a basis document is exported for the same reason `ReferenceSelect` is
// (docs/rules/renderer.md §3a): the feature that owns documents owns the one field that chooses
// one, including its in-place creation, rather than leaving that to a consumer.
export { BasisDocumentSelect } from './ui/BasisDocumentSelect';
