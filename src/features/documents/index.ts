export { createDocumentRoutes, documentsNavigationItem } from './routes';
// The field that picks a basis document is exported for the same reason `ReferenceSelect` is
// (docs/rules/renderer.md §3a): the feature that owns documents owns the one field that chooses
// one, and roadmap item 5 will add in-place creation inside it rather than in a consumer.
export { BasisDocumentSelect } from './ui/BasisDocumentSelect';
