import { z } from 'zod';

const identifierSchema = z.string().min(1);
const optionalTextSchema = z.string().nullable();
const pageLimitSchema = z.number().int().positive().max(200).optional();
const pageOffsetSchema = z.number().int().nonnegative().optional();

const holderSchema = z.strictObject({
  locationId: identifierSchema,
  personId: identifierSchema.nullable(),
});

const operationLineSchema = z.strictObject({
  inventoryItemId: identifierSchema,
  quantity: z.number().int().positive().refine(Number.isSafeInteger),
});

export const inventorySearchRequestSchema = z.strictObject({
  query: z.string(),
  limit: pageLimitSchema,
  offset: pageOffsetSchema,
  includeArchived: z.boolean().optional(),
});

export const inventoryCreateRequestSchema = z.strictObject({
  inventoryNumber: z.string(),
  name: z.string(),
  unit: z.string(),
  unitPriceMinor: z.number().int().nonnegative().refine(Number.isSafeInteger),
  bookNumber: optionalTextSchema,
  sheet: optionalTextSchema,
});

export const inventoryUpdateRequestSchema = z.strictObject({
  id: identifierSchema,
  request: z.strictObject({
    name: z.string(),
    bookNumber: optionalTextSchema,
    sheet: optionalTextSchema,
  }),
});

export const identifierRequestSchema = z.strictObject({ id: identifierSchema });

export const operationPostRequestSchema = z.strictObject({
  kind: z.enum(['OPENING', 'RECEIPT', 'TRANSFER', 'WRITEOFF', 'DISPOSAL']),
  state: z.enum(['DRAFT', 'POSTED']),
  operationDate: z.string(),
  note: optionalTextSchema,
  documentId: identifierSchema.nullable(),
  source: holderSchema.nullable(),
  destination: holderSchema.nullable(),
  lines: z.array(operationLineSchema).min(1),
});

export const operationUpdateRequestSchema = z.strictObject({
  id: identifierSchema,
  request: operationPostRequestSchema,
});

export const operationBasisDocumentRequestSchema = z.strictObject({
  operationId: identifierSchema,
  documentId: identifierSchema,
});

export const operationPolicyUpdateRequestSchema = z.strictObject({
  kind: z.enum(['OPENING', 'RECEIPT', 'TRANSFER', 'WRITEOFF', 'DISPOSAL']),
  required: z.boolean(),
});

export const documentSearchRequestSchema = z.strictObject({
  query: z.string(),
  documentTypeId: identifierSchema.optional(),
  statusId: identifierSchema.optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  completion: z.enum(['UNFINISHED', 'FINAL']).optional(),
  limit: pageLimitSchema,
  offset: pageOffsetSchema,
});

export const documentCreateRequestSchema = z.strictObject({
  documentTypeId: z.string(),
  number: z.string(),
  documentDate: z.string(),
  statusId: z.string(),
  note: optionalTextSchema,
});

export const documentUpdateRequestSchema = z.strictObject({
  id: identifierSchema,
  request: documentCreateRequestSchema,
});

export const documentStatusRequestSchema = z.strictObject({
  id: identifierSchema,
  statusId: identifierSchema,
});

export const documentLinkRequestSchema = z.strictObject({
  sourceDocumentId: identifierSchema,
  targetDocumentId: identifierSchema,
});

export const referenceKindSchema = z.enum([
  'LOCATION',
  'RESPONSIBLE_PERSON',
  'DOCUMENT_TYPE',
  'STATUS',
]);

export const referenceListRequestSchema = z.strictObject({
  kind: referenceKindSchema,
  includeInactive: z.boolean().optional(),
});

export const referenceCreateRequestSchema = z.strictObject({
  kind: referenceKindSchema,
  name: z.string(),
});

export const referenceUpdateRequestSchema = z.strictObject({
  kind: referenceKindSchema,
  id: identifierSchema,
  name: z.string(),
});

export const referenceDeactivateRequestSchema = z.strictObject({
  kind: referenceKindSchema,
  id: identifierSchema,
});

export const documentTypeStatusesRequestSchema = z.strictObject({
  documentTypeId: identifierSchema,
  includeInactive: z.boolean().optional(),
});

export const documentTypeStatusOrderRequestSchema = z.strictObject({
  documentTypeId: identifierSchema,
  statusIds: z.array(identifierSchema),
});

export const documentTypeStatusFinalityRequestSchema = z.strictObject({
  documentTypeId: identifierSchema,
  statusId: identifierSchema,
  isFinal: z.boolean(),
});

export type InventorySearchRequest = z.infer<typeof inventorySearchRequestSchema>;
export type InventoryCreateRequest = z.infer<typeof inventoryCreateRequestSchema>;
export type InventoryUpdateRequest = z.infer<typeof inventoryUpdateRequestSchema>;
export type IdentifierRequest = z.infer<typeof identifierRequestSchema>;
export type OperationPostRequest = z.infer<typeof operationPostRequestSchema>;
export type OperationUpdateRequest = z.infer<typeof operationUpdateRequestSchema>;
export type OperationBasisDocumentRequest = z.infer<typeof operationBasisDocumentRequestSchema>;
export type OperationPolicyUpdateRequest = z.infer<typeof operationPolicyUpdateRequestSchema>;
export type DocumentSearchRequest = z.infer<typeof documentSearchRequestSchema>;
export type DocumentCreateRequest = z.infer<typeof documentCreateRequestSchema>;
export type DocumentUpdateRequest = z.infer<typeof documentUpdateRequestSchema>;
export type DocumentStatusRequest = z.infer<typeof documentStatusRequestSchema>;
export type DocumentLinkRequest = z.infer<typeof documentLinkRequestSchema>;
export type ReferenceKind = z.infer<typeof referenceKindSchema>;
export type ReferenceListRequest = z.infer<typeof referenceListRequestSchema>;
export type ReferenceCreateRequest = z.infer<typeof referenceCreateRequestSchema>;
export type ReferenceUpdateRequest = z.infer<typeof referenceUpdateRequestSchema>;
export type ReferenceDeactivateRequest = z.infer<typeof referenceDeactivateRequestSchema>;
export type DocumentTypeStatusesRequest = z.infer<typeof documentTypeStatusesRequestSchema>;
export type DocumentTypeStatusOrderRequest = z.infer<typeof documentTypeStatusOrderRequestSchema>;
export type DocumentTypeStatusFinalityRequest = z.infer<typeof documentTypeStatusFinalityRequestSchema>;
