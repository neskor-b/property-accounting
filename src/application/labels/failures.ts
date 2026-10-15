import type { CatalogValueOverflow, StorageFailure } from '../storage-failure';

/** Every typed failure the label sheet export can return. */
export type LabelFailure =
  | StorageFailure
  | CatalogValueOverflow
  | {
      readonly code:
        | 'LABELS_NONE_SELECTED'
        | 'LABELS_TOO_MANY'
        | 'LABEL_CARD_NOT_FOUND'
        | 'LABEL_QR_TOO_LONG'
        | 'LABEL_BARCODE_NOT_ASCII'
        | 'LABEL_WRITE_FAILURE';
      readonly message: string;
    };
