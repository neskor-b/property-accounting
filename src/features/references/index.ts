// Reference catalogs (locations, responsible persons, statuses, accounting books, document
// registers, inventory categories) are configuration read by other features. Besides the read
// hooks, the feature exports the one field and the one panel that edit a catalog, so a form can
// create an entry without leaving it (specification §8.7).
export {
  useReferenceOptions,
  useDeactivateReference,
  invalidateReferenceOptions,
} from './api/reference-api';
export { ReferenceSelect } from './ui/ReferenceSelect';

// What links to the records of a kind; the operation type card shows its operation counts from it.
export { useReferenceUsage } from './api/reference-api';

// The settings screen mounts one ReferenceSection per catalog tab and reads only `tabLabel` from
// `referenceCopy`. See architecture.md, "Тонка фіча `settings`, панелі — у фіч-власниць".
export { ReferenceSection } from './ui/ReferenceSection';
export { referenceCopy } from './lib/reference-copy';

// The single-field name modal knows neither the catalog kind nor the mutation.
export { ReferenceNameModal } from './ui/ReferenceNameModal';

// The «Видалити» menu entry with its confirmation; `responsible-people`, `document-types` and
// `operation-types` mount it in the menus of their own tables, which do not use ReferenceSection.
export { useReferenceDeleteItem } from './model/use-reference-delete-item';

// The same entry as a button on the card page of a record.
export { ReferenceDeleteButton } from './ui/ReferenceDeleteButton';
