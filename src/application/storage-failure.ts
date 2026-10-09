/**
 * The one typed outcome for «the database could not be read or written». Every feature failure
 * union that can fail on storage includes `StorageFailure` rather than declaring its own copy.
 */
export type StorageFailure = { readonly code: 'STORAGE_FAILURE'; readonly message: string };

export const storageFailure: StorageFailure = {
  code: 'STORAGE_FAILURE',
  message: 'Не вдалося виконати операцію з даними',
};

/**
 * A catalog total or value does not fit the safe integer range, so the screen cannot show it. A
 * reader reports it instead of rounding; the public code is `CATALOG_VALUE_OVERFLOW`.
 */
export type CatalogValueOverflow = {
  readonly code: 'CATALOG_VALUE_OVERFLOW';
  readonly message: string;
};

export const catalogValueOverflow: CatalogValueOverflow = {
  code: 'CATALOG_VALUE_OVERFLOW',
  message: 'Облікове значення перевищує безпечний числовий діапазон',
};
