import type { DocumentFormInput } from './document-form-schema';

// Which field fixes which refusal (§9). The requisites form owns one catalog field — the
// registration journal — so REFERENCE_INACTIVE is unambiguous here.
const fieldByFailureCode: Readonly<Record<string, keyof DocumentFormInput>> = {
  DOCUMENT_NUMBER_REQUIRED: 'number',
  DOCUMENT_DATE_REQUIRED: 'documentDate',
  DOCUMENT_DATE_INVALID: 'documentDate',
  DOCUMENT_REGISTER_REQUIRED: 'registerId',
  DOCUMENT_REGISTER_ENTRY_REQUIRED: 'registerEntryNumber',
  DOCUMENT_REGISTRATION_DATE_INVALID: 'registeredOn',
  REFERENCE_INACTIVE: 'registerId',
  REFERENCE_NOT_FOUND: 'registerId',
};

export function documentSaveFailureField(code: string): keyof DocumentFormInput | null {
  return fieldByFailureCode[code] ?? null;
}
