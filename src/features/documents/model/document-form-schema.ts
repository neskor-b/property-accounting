import { z } from 'zod';
import type { DocumentDto } from '../../../shared/contracts';
import type { DocumentTypeDto } from '../../../shared/document-types/contract';
import type { DocumentDetailsRequest } from '../../../shared/schemas';

const isoDatePattern = /^\d{4}-\d{2}-\d{2}$/;

function blankTextToNull(value: string): string | null {
  const trimmedValue = value.trim();
  return trimmedValue.length === 0 ? null : trimmedValue;
}

function textField(isRequired: boolean, requiredMessage: string): z.ZodType<string | null, string> {
  return isRequired
    ? z
        .string()
        .trim()
        .min(1, requiredMessage)
        .transform((value): string | null => value)
    : z.string().transform(blankTextToNull);
}

function dateField(isRequired: boolean, requiredMessage: string): z.ZodType<string | null, string> {
  return textField(isRequired, requiredMessage).refine(
    (value) => value === null || isoDatePattern.test(value),
    { message: 'Вкажіть дату у форматі РРРР-ММ-ДД' },
  );
}

/**
 * The four requisite flags are all the requisites form reads off a document type. Naming and
 * exporting this narrower shape lets other schemas (e.g. the creation form) accept a document
 * type before its persisted record exists, without inventing a duplicate `DocumentTypeDto`.
 */
export type DocumentTypeRequisiteRequirements = Pick<
  DocumentTypeDto,
  'requiresNumber' | 'requiresDocumentDate' | 'requiresRegister' | 'requiresRegisterEntryNumber'
>;

/**
 * The form owns the requisites and the registration, and nothing else. The status and the
 * signature flag belong to the card's own controls, which write them through their own
 * commands; carrying them here as well would let a stale form roll back a change the user
 * has just made elsewhere on the same screen.
 */
export function buildDocumentFormSchema(documentType: DocumentTypeRequisiteRequirements) {
  return z.strictObject({
    documentTypeId: z.string().min(1, 'Оберіть тип документа'),
    number: textField(documentType.requiresNumber, 'Вкажіть номер документа'),
    documentDate: dateField(documentType.requiresDocumentDate, 'Вкажіть дату документа'),
    registerId: textField(documentType.requiresRegister, 'Вкажіть журнал реєстрації'),
    registerEntryNumber: textField(
      documentType.requiresRegisterEntryNumber,
      'Вкажіть номер запису в журналі',
    ),
    registeredOn: dateField(false, ''),
    note: textField(false, ''),
  });
}

export type DocumentFormSchema = ReturnType<typeof buildDocumentFormSchema>;

export type DocumentFormInput = z.input<DocumentFormSchema>;

export type DocumentFormValues = z.output<DocumentFormSchema>;

export function documentFormDefaults(
  document: DocumentDto | null,
  documentTypeId: string,
): DocumentFormInput {
  return {
    documentTypeId: document?.documentTypeId ?? documentTypeId,
    number: document?.number ?? '',
    documentDate: document?.documentDate ?? '',
    registerId: document?.registerId ?? '',
    registerEntryNumber: document?.registerEntryNumber ?? '',
    registeredOn: document?.registeredOn ?? '',
    note: document?.note ?? '',
  };
}

export function documentFormValuesToRequest(values: DocumentFormValues): DocumentDetailsRequest {
  return {
    documentTypeId: values.documentTypeId,
    number: values.number,
    documentDate: values.documentDate,
    registerId: values.registerId,
    registerEntryNumber: values.registerEntryNumber,
    registeredOn: values.registeredOn,
    note: values.note,
  };
}
