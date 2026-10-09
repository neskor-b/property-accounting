import { z } from 'zod';
import type { DocumentCreateRequest } from '../../../shared/documents/contract';
import {
  buildDocumentFormSchema,
  documentFormDefaults,
  documentFormValuesToRequest,
  type DocumentFormValues,
  type DocumentTypeRequisiteRequirements,
} from './document-form-schema';

/**
 * The creation form is the requisites form plus the one field the card owns elsewhere: the status.
 * Its validity is not checked here — an empty route is an obstacle visible before the save (§8.7),
 * so the form explains it and disables saving instead of letting the user press a button that the
 * repository would refuse with STATUS_NOT_ALLOWED_FOR_DOCUMENT_TYPE.
 */
/**
 * `null` is the state before a type is chosen: requirements come from the type (§5.2), so nothing
 * else can be required yet, and the only refusal the schema can produce is "Оберіть тип документа".
 */
export function buildDocumentCreateSchema(documentType: DocumentTypeRequisiteRequirements | null) {
  return z.strictObject({
    ...buildDocumentFormSchema(documentType ?? noRequirements).shape,
    statusId: z.string(),
  });
}

const noRequirements: DocumentTypeRequisiteRequirements = {
  requiresNumber: false,
  requiresDocumentDate: false,
  requiresRegister: false,
  requiresRegisterEntryNumber: false,
};

export type DocumentCreateSchema = ReturnType<typeof buildDocumentCreateSchema>;
export type DocumentCreateFormInput = z.input<DocumentCreateSchema>;
export type DocumentCreateFormValues = z.output<DocumentCreateSchema>;

/** `documentDate` lets a caller pre-fill the date it already knows (an ISO date), still editable. */
export function documentCreateDefaults(documentDate = ''): DocumentCreateFormInput {
  return { ...documentFormDefaults(null, ''), documentDate, statusId: '' };
}

/**
 * `statusId` arrives as an argument rather than off `values`, because what the form stores is the
 * user's explicit choice and what the document needs is the effective status — the route's default
 * until the user overrides it (`effectiveStatusId`). One resolution point, at the call site that
 * already holds the route.
 *
 * `isSigned` is always false: "усі підписи зібрано" is the card's own control (§5.3), and item 1 of
 * the checklist removed exactly this kind of second owner from the requisites form.
 */
export function documentCreateValuesToRequest(
  values: DocumentFormValues,
  statusId: string,
): DocumentCreateRequest {
  return { ...documentFormValuesToRequest(values), statusId, isSigned: false };
}
