import { z } from 'zod';
import type { DocumentDto, DocumentTypeDto } from '../../../shared/contracts';
import type { DocumentCreateRequest } from '../../../shared/schemas';

const isoDatePattern = /^\d{4}-\d{2}-\d{2}$/;

function blankTextToNull(value: string): string | null {
  const trimmedValue = value.trim();
  return trimmedValue.length === 0 ? null : trimmedValue;
}

function textField(isRequired: boolean, requiredMessage: string): z.ZodType<string | null, string> {
  return isRequired
    ? z.string().trim().min(1, requiredMessage).transform((value): string | null => value)
    : z.string().transform(blankTextToNull);
}

function dateField(isRequired: boolean, requiredMessage: string): z.ZodType<string | null, string> {
  return textField(isRequired, requiredMessage).refine(
    (value) => value === null || isoDatePattern.test(value),
    { message: 'Вкажіть дату у форматі РРРР-ММ-ДД' },
  );
}

export function buildDocumentFormSchema(documentType: DocumentTypeDto) {
  return z.strictObject({
    documentTypeId: z.string().min(1, 'Оберіть тип документа'),
    statusId: z.string().min(1, 'Оберіть статус документа'),
    number: textField(documentType.requiresNumber, 'Вкажіть номер документа'),
    documentDate: dateField(documentType.requiresDocumentDate, 'Вкажіть дату документа'),
    registerName: textField(documentType.requiresRegister, 'Вкажіть журнал реєстрації'),
    registerEntryNumber: textField(documentType.requiresRegisterEntryNumber, 'Вкажіть номер запису в журналі'),
    registeredOn: dateField(false, ''),
    isSigned: z.boolean(),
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
    statusId: document?.statusId ?? '',
    number: document?.number ?? '',
    documentDate: document?.documentDate ?? '',
    registerName: document?.registerName ?? '',
    registerEntryNumber: document?.registerEntryNumber ?? '',
    registeredOn: document?.registeredOn ?? '',
    isSigned: document?.isSigned ?? false,
    note: document?.note ?? '',
  };
}

export function documentFormValuesToRequest(values: DocumentFormValues): DocumentCreateRequest {
  return {
    documentTypeId: values.documentTypeId,
    number: values.number,
    documentDate: values.documentDate,
    statusId: values.statusId,
    registerName: values.registerName,
    registerEntryNumber: values.registerEntryNumber,
    registeredOn: values.registeredOn,
    isSigned: values.isSigned,
    note: values.note,
  };
}
