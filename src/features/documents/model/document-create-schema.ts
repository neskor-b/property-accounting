import { z } from 'zod';
import type { DocumentCreateRequest } from '../../../shared/documents/contract';
import {
  buildDocumentFormSchema,
  documentFormDefaults,
  documentFormValuesToRequest,
  type DocumentTypeRequisiteRequirements,
} from './document-form-schema';

/**
 * The creation form is the requisites form plus the document's starting state, which the card
 * changes afterwards: the status and the signed flag.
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
    isSigned: z.boolean(),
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
  return { ...documentFormDefaults(null, ''), documentDate, statusId: '', isSigned: false };
}

/**
 * `statusId` arrives as an argument rather than off `values`, because what the form stores is the
 * user's explicit choice and what the document needs is the effective status — the route's default
 * until the user overrides it (`effectiveStatusId`). One resolution point, at the call site that
 * already holds the route.
 */
export function documentCreateValuesToRequest(
  values: DocumentCreateFormValues,
  statusId: string,
): DocumentCreateRequest {
  return { ...documentFormValuesToRequest(values), statusId, isSigned: values.isSigned };
}
