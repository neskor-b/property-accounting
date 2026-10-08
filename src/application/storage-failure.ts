/**
 * The one typed outcome for «the database could not be read or written». Every feature failure
 * union that can fail on storage includes `StorageFailure` rather than declaring its own copy.
 */
export type StorageFailure = { readonly code: 'STORAGE_FAILURE'; readonly message: string };

export const storageFailure: StorageFailure = {
  code: 'STORAGE_FAILURE',
  message: 'Не вдалося виконати операцію з даними',
};
