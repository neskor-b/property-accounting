// Initialize the leaf schema before routes load forms that consume it through this public API.
export { basisDocumentChoiceSchema } from './model/basis-document-choice-schema';
export { createDocumentRoutes, documentsNavigationItem } from './routes';
// The basis block of every form that posts an operation (wizard, initial balance, Excel import),
// with the pure rules those forms apply to its value.
export { BasisDocumentFields } from './ui/BasisDocumentFields';
export {
  basisDocumentIdsOf,
  basisFailureFields,
  hasRequiredBasisDocuments,
  keepAllowedChoices,
  type BasisDocumentChoice,
} from './lib/basis-document-choice';
// The same creation modal a basis field opens; the inventory card's documents tab
// creates a document and attaches it (design §3.7), so one form, one duplicate warning.
export { DocumentCreateModal } from './ui/DocumentCreateModal';
// Generated files and basis fields reuse this feature-owned source with their allowed type filter.
export { useDocumentOptionSource } from './api/document-api';
// An operation change alters the related operations on a document card.
export { invalidateDocument } from './api/document-api';
// The inventory list filters by one document: its field offers only documents linked to inventory,
// and its chip names the applied document with the same label the field shows.
export { useDocumentLabel } from './api/document-api';
export { formatDocumentLabel } from './lib/format-document-label';
// An operation's basis documents in a narrow column: first link and «+N» with all of them.
export { BasisDocumentsSummary } from './ui/BasisDocumentsSummary';
