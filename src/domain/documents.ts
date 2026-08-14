import { isValidCalendarDate } from './calendar-date';
import type { DocumentTypeRequirements } from './document-types';
import { err, ok, type Result } from './result';

export type DocumentInput = {
  readonly documentTypeId: string;
  readonly number: string | null;
  readonly documentDate: string | null;
  readonly statusId: string;
  readonly registerName: string | null;
  readonly registerEntryNumber: string | null;
  readonly registeredOn: string | null;
  readonly isSigned: boolean;
  readonly note: string | null;
};

export type DocumentError = {
  readonly code:
    | 'DOCUMENT_TYPE_REQUIRED'
    | 'DOCUMENT_NUMBER_REQUIRED'
    | 'DOCUMENT_DATE_REQUIRED'
    | 'DOCUMENT_DATE_INVALID'
    | 'DOCUMENT_REGISTER_REQUIRED'
    | 'DOCUMENT_REGISTER_ENTRY_REQUIRED'
    | 'DOCUMENT_REGISTRATION_DATE_INVALID'
    | 'DOCUMENT_STATUS_REQUIRED';
  readonly message: string;
};

function normalizeOptional(value: string | null): string | null {
  const normalized = value?.trim() ?? null;
  return normalized === '' ? null : normalized;
}

function requiredText(
  value: string,
  failure: DocumentError,
): Result<string, DocumentError> {
  const normalized = value.trim();
  return normalized.length === 0 ? err(failure) : ok(normalized);
}

export function validateDocumentInput(
  input: DocumentInput,
  requirements: DocumentTypeRequirements,
): Result<DocumentInput, DocumentError> {
  const documentType = requiredText(input.documentTypeId, {
    code: 'DOCUMENT_TYPE_REQUIRED',
    message: 'Тип документа є обов’язковим',
  });
  if (!documentType.ok) {
    return documentType;
  }
  const status = requiredText(input.statusId, {
    code: 'DOCUMENT_STATUS_REQUIRED',
    message: 'Статус документа є обов’язковим',
  });
  if (!status.ok) {
    return status;
  }

  const number = normalizeOptional(input.number);
  if (requirements.requiresNumber && number === null) {
    return err({
      code: 'DOCUMENT_NUMBER_REQUIRED',
      message: 'Номер документа є обов’язковим',
    });
  }

  const documentDate = normalizeOptional(input.documentDate);
  if (requirements.requiresDocumentDate && documentDate === null) {
    return err({
      code: 'DOCUMENT_DATE_REQUIRED',
      message: 'Дата документа є обов’язковою',
    });
  }
  if (documentDate !== null && !isValidCalendarDate(documentDate)) {
    return err({
      code: 'DOCUMENT_DATE_INVALID',
      message: 'Дата документа має бути календарною датою у форматі YYYY-MM-DD',
    });
  }

  const registerName = normalizeOptional(input.registerName);
  if (requirements.requiresRegister && registerName === null) {
    return err({
      code: 'DOCUMENT_REGISTER_REQUIRED',
      message: 'Журнал реєстрації є обов’язковим',
    });
  }

  const registerEntryNumber = normalizeOptional(input.registerEntryNumber);
  if (requirements.requiresRegisterEntryNumber && registerEntryNumber === null) {
    return err({
      code: 'DOCUMENT_REGISTER_ENTRY_REQUIRED',
      message: 'Номер запису в журналі є обов’язковим',
    });
  }

  const registeredOn = normalizeOptional(input.registeredOn);
  if (registeredOn !== null && !isValidCalendarDate(registeredOn)) {
    return err({
      code: 'DOCUMENT_REGISTRATION_DATE_INVALID',
      message: 'Дата реєстрації має бути календарною датою у форматі YYYY-MM-DD',
    });
  }

  return ok({
    documentTypeId: documentType.value,
    number,
    documentDate,
    statusId: status.value,
    registerName,
    registerEntryNumber,
    registeredOn,
    isSigned: input.isSigned,
    note: normalizeOptional(input.note),
  });
}
