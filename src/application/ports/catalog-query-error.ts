/**
 * A thrown stand-in for a typed failure, kept only until the home reader returns `Result`s: its
 * `code` is a public error code and `secureHandler` maps it. Every other catalog read already
 * returns `StorageFailure` or `CatalogValueOverflow` as a value.
 */
export class CatalogQueryError extends Error {
  public readonly code: 'STORAGE_FAILURE' | 'CATALOG_VALUE_OVERFLOW';

  public constructor(code: CatalogQueryError['code'], message: string) {
    super(message);
    this.name = 'CatalogQueryError';
    this.code = code;
  }
}
