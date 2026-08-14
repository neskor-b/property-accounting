import { err, ok, type Result } from './result';

export type DocumentTypeRequirements = {
  readonly requiresNumber: boolean;
  readonly requiresDocumentDate: boolean;
  readonly requiresRegister: boolean;
  readonly requiresRegisterEntryNumber: boolean;
};

export type DocumentTypeError = {
  readonly code:
    | 'DOCUMENT_TYPE_NAME_REQUIRED'
    | 'DUPLICATE_STATUS_CONFIGURATION'
    | 'STATUS_ROUTE_REQUIRED';
  readonly message: string;
};

export function normalizeDocumentTypeName(
  name: string,
): Result<string, DocumentTypeError> {
  const normalized = name.trim();
  return normalized.length === 0
    ? err({
        code: 'DOCUMENT_TYPE_NAME_REQUIRED',
        message: 'Назва типу документа є обов’язковою',
      })
    : ok(normalized);
}

export function validateStatusRoute(
  statusIds: readonly string[],
): Result<readonly string[], DocumentTypeError> {
  if (statusIds.length === 0) {
    return err({
      code: 'STATUS_ROUTE_REQUIRED',
      message: 'Тип документа має мати щонайменше один статус',
    });
  }
  if (new Set(statusIds).size !== statusIds.length) {
    return err({
      code: 'DUPLICATE_STATUS_CONFIGURATION',
      message: 'Статус не можна додати до типу документа двічі',
    });
  }
  return ok(statusIds);
}
