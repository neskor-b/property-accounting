import { isValidCalendarDate } from './calendar-date';
import { err, ok, type Result } from './result';

export type DocumentInput = {
  readonly documentTypeId: string;
  readonly number: string;
  readonly documentDate: string;
  readonly statusId: string;
  readonly note: string | null;
};

export type DocumentError = {
  readonly code:
    | 'DOCUMENT_TYPE_REQUIRED'
    | 'DOCUMENT_NUMBER_REQUIRED'
    | 'DOCUMENT_DATE_INVALID'
    | 'DOCUMENT_STATUS_REQUIRED';
  readonly message: string;
};

function requiredText(
  value: string,
  failure: DocumentError,
): Result<string, DocumentError> {
  const normalized = value.trim();
  return normalized.length === 0 ? err(failure) : ok(normalized);
}

export function validateDocumentInput(
  input: DocumentInput,
): Result<DocumentInput, DocumentError> {
  const documentType = requiredText(input.documentTypeId, {
    code: 'DOCUMENT_TYPE_REQUIRED',
    message: 'Тип документа є обов’язковим',
  });
  if (!documentType.ok) {
    return documentType;
  }
  const number = requiredText(input.number, {
    code: 'DOCUMENT_NUMBER_REQUIRED',
    message: 'Номер документа є обов’язковим',
  });
  if (!number.ok) {
    return number;
  }
  if (!isValidCalendarDate(input.documentDate)) {
    return err({
      code: 'DOCUMENT_DATE_INVALID',
      message: 'Дата документа має бути календарною датою у форматі YYYY-MM-DD',
    });
  }
  const status = requiredText(input.statusId, {
    code: 'DOCUMENT_STATUS_REQUIRED',
    message: 'Статус документа є обов’язковим',
  });
  if (!status.ok) {
    return status;
  }
  const normalizedNote = input.note?.trim() ?? null;
  return ok({
    documentTypeId: documentType.value,
    number: number.value,
    documentDate: input.documentDate,
    statusId: status.value,
    note: normalizedNote === '' ? null : normalizedNote,
  });
}
