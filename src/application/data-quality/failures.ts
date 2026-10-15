import type { StorageFailure } from '../storage-failure';

/** The only expected failure of the check: the database could not be read. */
export type DataQualityFailure = StorageFailure;
