import type { DocumentCreateFormInput } from './document-create-schema';
import type { DocumentFormInput } from './document-form-schema';

// Which field fixes which refusal (§9). The requisites form owns one catalog field — the
// registration journal — so REFERENCE_INACTIVE is unambiguous here.
//
// CATALOG_RECORD_NOT_FOUND is deliberately not mapped here: `ManageDocuments` returns it both for
// "the registration journal you selected no longer exists" and for "the document itself no longer
// exists", and `PublicError` carries only `{code, message}` — no recordType to tell the two apart
// at this layer. An unmapped code falls through to the generic footer alert, which stays correct
// for both cases; disambiguating it is reference-catalog-screen territory (roadmap item 9, §8.5).
const fieldByFailureCode: Readonly<Record<string, keyof DocumentFormInput>> = {
  DOCUMENT_NUMBER_REQUIRED: 'number',
  DOCUMENT_DATE_REQUIRED: 'documentDate',
  DOCUMENT_DATE_INVALID: 'documentDate',
  DOCUMENT_REGISTER_REQUIRED: 'registerId',
  DOCUMENT_REGISTER_ENTRY_REQUIRED: 'registerEntryNumber',
  DOCUMENT_REGISTRATION_DATE_INVALID: 'registeredOn',
  REFERENCE_INACTIVE: 'registerId',
};

export function documentSaveFailureField(code: string): keyof DocumentFormInput | null {
  return fieldByFailureCode[code] ?? null;
}

// The creation form carries two fields the requisites form does not — the type and the status —
// so it maps three more codes onto them. Everything else is the same catalog of refusals.
const fieldByCreateFailureCode: Readonly<Record<string, keyof DocumentCreateFormInput>> = {
  ...fieldByFailureCode,
  DOCUMENT_TYPE_REQUIRED: 'documentTypeId',
  DOCUMENT_TYPE_NOT_FOUND: 'documentTypeId',
  DOCUMENT_STATUS_REQUIRED: 'statusId',
  STATUS_NOT_ALLOWED_FOR_DOCUMENT_TYPE: 'statusId',
};

export function documentCreateSaveFailureField(
  code: string,
): keyof DocumentCreateFormInput | null {
  return fieldByCreateFailureCode[code] ?? null;
}
