import { err, ok, type Result } from './result';

export type ReferenceNameFailure = {
  code: 'REFERENCE_NAME_REQUIRED';
  message: 'Назва довідникового запису є обов’язковою';
};

export function normalizeReferenceName(name: string): Result<string, ReferenceNameFailure> {
  const normalized = name.trim();
  if (normalized.length === 0) {
    return err({
      code: 'REFERENCE_NAME_REQUIRED',
      message: 'Назва довідникового запису є обов’язковою',
    });
  }
  return ok(normalized);
}
